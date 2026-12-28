import { randomUUID } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import { formatLoadSummary, summarizeLoad, type LatencySample } from './metrics.js';

type LoadConfig = {
  targetUrl: string;
  concurrency: number;
  messagesPerClient: number;
  durationMs: number;
};

type AuthSession = {
  token: string;
  user: { id: string; role: string };
};

const DEFAULTS: LoadConfig = {
  targetUrl: 'http://localhost:4000',
  concurrency: 4,
  messagesPerClient: 5,
  durationMs: 15_000,
};

async function main(): Promise<void> {
  const config = readConfig(process.argv.slice(2), process.env);
  await assertApiReachable(config.targetUrl);

  const samples: LatencySample[] = [];
  const started = Date.now();
  const deadline = started + config.durationMs;
  const workers = Array.from({ length: config.concurrency }, (_, index) =>
    runWorker(index, config, deadline, samples).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Worker ${index} stopped: ${message}`);
    }),
  );
  await Promise.all(workers);

  const summary = summarizeLoad(samples, Date.now() - started);
  console.log(formatLoadSummary(summary));
  console.log('');
  console.log(
    `Target ${config.targetUrl} · concurrency ${config.concurrency} · messages/client ${config.messagesPerClient} · duration budget ${config.durationMs} ms`,
  );

  if (summary.errors > 0 || summary.total === 0) {
    process.exitCode = 1;
  }
}

async function runWorker(
  index: number,
  config: LoadConfig,
  deadline: number,
  samples: LatencySample[],
): Promise<void> {
  const role = index % 2 === 0 ? 'CUSTOMER' : 'AGENT';
  const session = await timed(samples, () => demoLogin(config.targetUrl, role));
  const socket = await connectSocket(config.targetUrl, session.token);

  try {
    if (role === 'CUSTOMER') {
      await runCustomer(config, deadline, samples, session, socket);
    } else {
      await runAgent(config, deadline, samples, session, socket);
    }
  } finally {
    socket.disconnect();
  }
}

async function runCustomer(
  config: LoadConfig,
  deadline: number,
  samples: LatencySample[],
  session: AuthSession,
  socket: Socket,
): Promise<void> {
  const created = await timed(samples, () =>
    apiJson<{ conversation: { id: string } }>(config.targetUrl, '/api/conversations', {
      method: 'POST',
      token: session.token,
      body: {
        subject: `Load test ${randomUUID()}`,
        initialMessage: {
          body: 'Load-test customer opening message',
          clientMessageId: randomUUID(),
        },
      },
    }),
  );

  await joinConversation(socket, created.conversation.id);

  let sent = 0;
  while (sent < config.messagesPerClient && Date.now() < deadline) {
    const clientMessageId = randomUUID();
    await timed(samples, () =>
      emitAck(socket, 'message:send', {
        conversationId: created.conversation.id,
        body: `Load-test customer message ${sent + 1}`,
        clientMessageId,
      }),
    );
    sent += 1;
  }

  await timed(samples, () =>
    apiJson(config.targetUrl, `/api/conversations/${created.conversation.id}`, {
      token: session.token,
    }),
  );
}

async function runAgent(
  config: LoadConfig,
  deadline: number,
  samples: LatencySample[],
  session: AuthSession,
  socket: Socket,
): Promise<void> {
  let sent = 0;
  while (sent < config.messagesPerClient && Date.now() < deadline) {
    const inbox = await timed(samples, () =>
      apiJson<{ conversations: Array<{ id: string; status: string }> }>(
        config.targetUrl,
        '/api/conversations?status=OPEN&limit=20',
        { token: session.token },
      ),
    );
    const conversation = inbox.conversations[0];
    if (!conversation) {
      await sleep(100);
      continue;
    }

    await joinConversation(socket, conversation.id);
    await timed(samples, () =>
      emitAck(socket, 'message:send', {
        conversationId: conversation.id,
        body: `Load-test agent reply ${sent + 1}`,
        clientMessageId: randomUUID(),
      }),
    );
    sent += 1;
  }
}

async function demoLogin(
  targetUrl: string,
  role: 'CUSTOMER' | 'AGENT',
): Promise<AuthSession> {
  return apiJson<AuthSession>(targetUrl, '/api/auth/demo', {
    method: 'POST',
    body: { role },
  });
}

async function assertApiReachable(targetUrl: string): Promise<void> {
  try {
    const response = await fetch(new URL('/health', `${targetUrl}/`));
    if (!response.ok) {
      throw new Error(`Health check returned ${response.status}`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Load test needs a running ResolveAI API at ${targetUrl}. ${message}`,
    );
  }
}

function connectSocket(targetUrl: string, token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(targetUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: false,
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket.IO connection timed out'));
    }, 8_000);
    socket.on('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on('connect_error', (error) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(error);
    });
  });
}

async function joinConversation(socket: Socket, conversationId: string): Promise<void> {
  const ack = await emitAck<{ ok: boolean }>(socket, 'conversation:join', {
    conversationId,
  });
  if (!ack.ok) {
    throw new Error(`Failed to join conversation ${conversationId}`);
  }
}

function emitAck<T>(socket: Socket, event: string, payload: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Socket acknowledgement timed out for ${event}`));
    }, 8_000);
    socket.emit(event, payload, (response: T) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

async function apiJson<T>(
  targetUrl: string,
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const response = await fetch(new URL(path, `${targetUrl}/`), {
    method: options.method ?? 'GET',
    headers: {
      Accept: 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (!response.ok) {
    throw new Error(
      `${options.method ?? 'GET'} ${path} failed with ${response.status}`,
    );
  }
  return (await response.json()) as T;
}

async function timed<T>(samples: LatencySample[], work: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    const result = await work();
    samples.push({ ok: true, latencyMs: Date.now() - started });
    return result;
  } catch (error) {
    samples.push({ ok: false, latencyMs: Date.now() - started });
    throw error;
  }
}

function readConfig(argv: string[], env: NodeJS.ProcessEnv): LoadConfig {
  const flags = parseFlags(argv);
  return {
    targetUrl: flags['target-url'] ?? env.TARGET_URL ?? DEFAULTS.targetUrl,
    concurrency: readPositiveInt(
      flags.concurrency ?? env.CONCURRENCY,
      DEFAULTS.concurrency,
    ),
    messagesPerClient: readPositiveInt(
      flags['messages-per-client'] ?? env.MESSAGES_PER_CLIENT,
      DEFAULTS.messagesPerClient,
    ),
    durationMs: readPositiveInt(
      flags['duration-ms'] ?? env.DURATION_MS,
      DEFAULTS.durationMs,
    ),
  };
}

function parseFlags(argv: string[]): Record<string, string> {
  const flags: Record<string, string> = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token?.startsWith('--')) {
      continue;
    }
    const trimmed = token.slice(2);
    const eq = trimmed.indexOf('=');
    if (eq >= 0) {
      flags[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
      continue;
    }
    const next = argv[index + 1];
    if (next && !next.startsWith('--')) {
      flags[trimmed] = next;
      index += 1;
    }
  }
  return flags;
}

function readPositiveInt(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Expected a positive integer, received ${value}`);
  }
  return parsed;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
