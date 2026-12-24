import type { BlockShelf, Contract } from '#core';
import assetCast from '../../blocks/asset.cast/block.ts';
import audioTiming from '../../blocks/audio.timing/block.ts';
import castingJoin from '../../blocks/casting.join/block.ts';
import gate from '../../blocks/gate.approve/block.ts';
import sceneDirect from '../../blocks/scene.direct/block.ts';
import scenePack from '../../blocks/scene.pack/block.ts';
import sceneRender from '../../blocks/scene.render/block.ts';
import sceneReview from '../../blocks/scene.review/block.ts';
import storyFacts from '../../blocks/story.facts/block.ts';
import videoRender from '../../blocks/video.render/block.ts';

/** The blocks a flow file may name. A new block is added here. */
export const shelf: BlockShelf = {
  'gate.approve': ({ item, ...show }) => gate(item as Contract, show),
  'story.facts': storyFacts, 'asset.cast': assetCast, 'casting.join': castingJoin, 'audio.timing': audioTiming, 'scene.pack': scenePack, 'scene.direct': sceneDirect,
  'scene.review': sceneReview, 'scene.render': sceneRender, 'video.render': videoRender,
};
