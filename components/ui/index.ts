// The kit (Native, 2026-12-06): import every primitive from '@/components/ui'.
// docs/design-system.md documents each one; /kit renders every state.
export { Icon, ICON_NAMES, type IconName } from './icons';
export {
  Button, ButtonLink, IconButton, Field, Input, Textarea, Select, SearchField, Checkbox,
  Chip, Badge, Kbd, Avatar, Spinner, Progress, Divider, Empty,
  type ButtonVariant, type ButtonSize, type Tone,
} from './controls';
export {
  Stat, Tally, InlineTally, Dir, Meter, Spark, List, Row, Record, Callout, AnswerBlock, DocSection, fmtCount,
  type Direction,
} from './data';
export { Segmented, Switch, MenuButton, Popover, Inspector, Shortcut, type MenuItem, type MenuEntry } from './interactive';
