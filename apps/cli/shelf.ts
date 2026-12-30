import type { BlockShelf, Contract } from '#core';
import assetCast from '../../blocks/asset.cast/block.ts';
import assetDescribe from '../../blocks/asset.describe/block.ts';
import assetGenerate from '../../blocks/asset.generate/block.ts';
import assetEdit from '../../blocks/asset.edit/block.ts';
import assetIndex from '../../blocks/asset.index/block.ts';
import assetSheet from '../../blocks/asset.sheet/block.ts';
import audioTiming from '../../blocks/audio.timing/block.ts';
import castingAsks from '../../blocks/casting.asks/block.ts';
import castingJoin from '../../blocks/casting.join/block.ts';
import faceDescribe from '../../blocks/face.describe/block.ts';
import faceList from '../../blocks/face.list/block.ts';
import faceSheet from '../../blocks/face.sheet/block.ts';
import faceTell from '../../blocks/face.tell/block.ts';
import gate from '../../blocks/gate.approve/block.ts';
import sceneDirect from '../../blocks/scene.direct/block.ts';
import scenePack from '../../blocks/scene.pack/block.ts';
import sceneRender from '../../blocks/scene.render/block.ts';
import storyFacts from '../../blocks/story.facts/block.ts';
import sceneHands from '../../blocks/scene.hands/block.ts';
import videoRender from '../../blocks/video.render/block.ts';

/** The blocks a flow file may name. A new block is added here. */
export const shelf: BlockShelf = {
  'gate.approve': ({ item, ...show }) => gate(item as Contract, show),
  'story.facts': storyFacts, 'asset.index': assetIndex, 'asset.sheet': assetSheet, 'asset.describe': assetDescribe, 'asset.cast': assetCast, 'asset.edit': assetEdit, 'asset.generate': assetGenerate, 'face.list': faceList, 'face.sheet': faceSheet, 'face.describe': faceDescribe, 'face.tell': faceTell, 'casting.asks': castingAsks, 'casting.join': castingJoin, 'audio.timing': audioTiming, 'scene.pack': scenePack, 'scene.hands': sceneHands, 'scene.direct': sceneDirect,
  'scene.render': sceneRender, 'video.render': videoRender,
};
