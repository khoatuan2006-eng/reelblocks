import type { AssetIndex, FaceSource, LayerRef, Shape } from '#contracts';
import type { PsdLayer, PsdTree } from '#assets';

type Tree = Exclude<PsdTree, { error: string }>;

// The naming convention of the library's character files: a group of poses, groups of faces.
const POSES = /^(动作|姿势|姿态)/;
const FACES = /表情|瞳孔/;
/** "Standing", the pose every set has. */
const FIRST_POSE = '站立';
const FULL = 0.97;
const OPAQUE = 0.95;

/** Reads the meaning of a layer tree. Uses the structure only, never the file name. */
export function classify(file: { id: string; name: string }, tree: Tree): AssetIndex {
  const tops = tree.layers.filter(l => !l.path.includes('/'));
  const within = (l: PsdLayer, group: PsdLayer) => l.path.startsWith(group.path + '/');
  const childrenOf = (group: PsdLayer) => tree.layers.filter(l => within(l, group) && l.kind !== 'group');
  /** The layers themselves, with every group opened. */
  const opened = (layers: PsdLayer[]) => layers.flatMap(l => (l.kind === 'group' ? childrenOf(l) : [l])).filter(hasArea);
  const is = (l: PsdLayer, name: RegExp) => name.test(l.name.trim());

  const poseGroups = tops.filter(l => l.kind === 'group' && is(l, POSES));
  // Usually beside the poses, sometimes inside their group. Of nested face groups only the outer one counts.
  const faceGroups = tree.layers
    .filter(l => l.kind === 'group' && is(l, FACES) && !is(l, POSES))
    .filter((l, _, all) => !all.some(outer => within(l, outer)));
  const sample = poseGroups.length ? tops.find(l => l.kind !== 'group' && is(l, FACES) && l.ink) : undefined;
  const faces = faceGroups.flatMap(g => opened([g]).map(l => ({ ...ref(l), set: g.name.trim() })));

  const rest = tops
    .filter(l => !poseGroups.includes(l) && !faceGroups.includes(l) && l !== sample && !isStage(l, tree.canvas))
    // A hidden group reports an empty box, so measure it by its layers.
    .map(l => (l.kind === 'group' ? { ...l, box: union(opened([l]).map(c => c.box)) ?? l.box } : l))
    .filter(hasArea);

  // A few files leave the poses loose or name their group otherwise. Faces, or the standing pose, give them away.
  const loosePoses = !poseGroups.length && (faceGroups.length > 0 || rest.some(l => l.name.trim() === FIRST_POSE));
  const poses = opened(loosePoses ? rest : poseGroups)
    .filter(l => !faceGroups.some(g => within(l, g)))
    .map(ref);

  const isCharacter = poses.length > 0 || faces.length > 0;
  const isScene = !isCharacter && fillsCanvas(rest, tree.canvas);
  // A group is one part of a scene. Anywhere else it is only a folder, and each layer in it is an item.
  const items = loosePoses ? [] : isScene ? rest : opened(rest);
  const shape: Shape = isCharacter ? 'character' : isScene ? 'scene' : !tops.length ? 'merged' : !items.length ? 'empty' : items.length > 1 ? 'sheet' : 'single';
  const faceSource: FaceSource | null = !isCharacter ? null : faces.length ? 'own' : sample ? 'shared' : 'unseen';
  return {
    status: 'ok',
    id: file.id,
    name: file.name,
    canvas: tree.canvas,
    shape,
    poses,
    faces,
    faceSource,
    faceAnchor: faceSource === 'shared' ? sample!.ink! : null,
    items: items.map(ref),
  };
}

/** One solid layer, or a picture painted in several: each spans the canvas, none is solid alone. Items have boxes of their own. */
function fillsCanvas(layers: PsdLayer[], canvas: [number, number]): boolean {
  const full = layers.filter(l => coverage(l.box, canvas) >= FULL);
  // The reader does not flatten groups, so a group that spans the canvas counts as solid.
  return full.length >= 2 || full.some(l => l.kind === 'group' || (l.opaque ?? 0) >= OPAQUE);
}

/** The plain coloured backdrop the drawing tool puts behind every export. */
const isStage = (l: PsdLayer, canvas: [number, number]): boolean =>
  l.flat === true && (l.opaque ?? 0) >= OPAQUE && coverage(l.box, canvas) >= FULL;

const hasArea = (l: PsdLayer): boolean => l.box[2] > l.box[0] && l.box[3] > l.box[1];
const ref = (l: PsdLayer): LayerRef => ({ path: l.path, name: l.name.trim(), box: l.box });

function coverage([l, t, r, b]: PsdLayer['box'], [w, h]: [number, number]): number {
  return (Math.max(0, Math.min(w, r) - Math.max(0, l)) * Math.max(0, Math.min(h, b) - Math.max(0, t))) / (w * h);
}

function union(boxes: PsdLayer['box'][]): PsdLayer['box'] | undefined {
  if (!boxes.length) return undefined;
  const side = (i: 0 | 1 | 2 | 3, pick: (...n: number[]) => number) => pick(...boxes.map(b => b[i]));
  return [side(0, Math.min), side(1, Math.min), side(2, Math.max), side(3, Math.max)];
}
