import { avatarUrl } from "@/components/git-graph/rows.utils";
import { useAvatar } from "@/lib/avatar-cache";

export interface AvatarImgProps {
  hash: string | null;
  size: number;
  alt?: string;
}

/**
 * An author's picture over their initials (details panel): drawn only once the page has it loaded (see
 * lib/avatar-cache), so a picture seen before shows at once and a missing one never flashes.
 */
export function AvatarImg({ hash, size, alt = "" }: AvatarImgProps) {
  const src = useAvatar(hash ? avatarUrl(hash, size) : null);
  return src ? <img src={src} alt={alt} className="absolute inset-0 size-full" /> : null;
}
