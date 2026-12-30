import { CastingLock, SceneVideo } from '#contracts';

/** Scenes that cannot be built because none of their places has a picture. Nothing else about a casting is asked. */
const nowhere = (type: string, item: unknown): string[] => (type === CastingLock.type ? (item as CastingLock).nowhere : []);

/** A film stops for the user only when a scene has no place to be in. A finished scene goes on by itself, and may be remarked on whenever the user likes. */
export const asks = (type: string, item: unknown): boolean => type !== SceneVideo.type && (type !== CastingLock.type || nowhere(type, item).length > 0);

/** What keeps an approval from standing: a gate changes nothing, and a film would only stop later where nothing is left to answer. */
export function problems(type: string, shown: unknown, approved: unknown): string[] {
  // Both went through the same schema, so their keys stand in the same order.
  const same = JSON.stringify(shown) === JSON.stringify(approved), homeless = nowhere(type, approved);
  return [
    ...(same ? [] : [`${type} không sửa ngay tại cổng được, hãy trả lại kèm góp ý`]),
    ...(homeless.length ? [`${homeless.join(', ')} chưa có nơi chốn nào có hình nên không dựng được. Hãy trả lại cho phần chọn tài nguyên, ghi rõ nơi nào thay được`] : []),
  ];
}
