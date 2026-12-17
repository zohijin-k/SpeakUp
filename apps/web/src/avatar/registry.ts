export type AvatarStyle = 'cat' | 'default' | 'date-suit';

const REGISTRY: Record<AvatarStyle, string> = {
  cat: '/avatars/cat.vrm',
  default: '/avatars/default.vrm',
  'date-suit': '/avatars/date-suit.vrm',
};

export function resolveAvatarUrl(style?: string | null): string {
  const key = (style ?? 'cat') as AvatarStyle;
  return Object.hasOwn(REGISTRY,key) ? REGISTRY[key] : REGISTRY.cat;
}
