// Stageshow kit — MIT License, Copyright (c) 2026 Benji Taylor.
// See ../LICENSE. This entry exports the parts the ResolveAI landing demo uses.
// Components import their own CSS, so no separate style import is required.

export { Stage } from './stage';
export { useReducedMotion } from './reduced-motion';
export type { StageProps, Play, LookTokens } from './stage';
export type { Act, Script } from './act';
export type { Point, Rect, Target } from './measure';
export type { Layout } from './looks';
export { Window, Bar, Text } from './window';
export type { WindowProps, BarProps, TextProps } from './window';
export { Thread, Bubble, Receipt } from './messages';
export { Collapse } from './motion/Collapse';
export { Count } from './motion/Count';
export type { CountProps } from './motion/Count';
export { Connector } from './motion/Connector';
export type { ConnectorProps } from './motion/Connector';
export { Roll } from './motion/Roll';
export { Stream } from './motion/Stream';
export { States } from './motion/States';
export { Avatar, Icon, Meter, Row } from './parts';
export type { AvatarProps, IconName, RowProps } from './parts';
export { Badge, Button } from './controls';
export type { ButtonProps } from './controls';
