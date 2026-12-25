// How a layer goes or comes: programs from gl-transitions 3.9.0 (each names its author, licence in `shaders/fades`), run from nothing to the layer.
import type { Canvas } from '@napi-rs/canvas';
import type { Effect } from '#contracts';
import { patched, shaded, shaderAt, type Area } from './gpu.ts';
import { dissolved } from './layers.ts';
import type { Matrix } from './stage.ts';

/** They count from the bottom up, and ask for the picture before and the one after. Before there is nothing. */
const BEFORE = 'varying vec2 vTextureCoord;uniform sampler2D uSampler;uniform float progress,ratio;vec4 getFromColor(vec2 uv){return vec4(0.);}vec4 getToColor(vec2 uv){return texture2D(uSampler,vec2(uv.x,1.-uv.y));}';
const AFTER = 'void main(){gl_FragColor=transition(vec2(vTextureCoord.x,1.-vTextureCoord.y));}';

/** What is left of a layer that is there only by `opacity`. `area` is where on the canvas it is, `place` as in `dissolved`. */
export function faded(name: Effect['name'], layer: Canvas, opacity: number, place: Matrix, area: Area): Canvas {
  if (name === 'dissolve') return dissolved(layer, opacity, place);
  return patched(layer, area, shaded(layer, area, `${BEFORE}\n${shaderAt(`fades/${name}.glsl`)}\n${AFTER}`, { progress: opacity, ratio: area[2] / area[3] }));
}
