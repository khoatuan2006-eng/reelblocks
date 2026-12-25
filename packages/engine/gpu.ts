// Runs the small programs that others wrote for graphics cards (`shaders`) on a layer.
// The library behind it works in a process of its own, never in a second thread of one: `film.ts` draws in processes for that.
import { readFileSync } from 'node:fs';
import createContext from 'gl';
import { createCanvas, type Canvas } from '@napi-rs/canvas';

export type Uniform = number | boolean | readonly number[] | { int: number };
/** Part of a canvas, in pixels: left, top, width, height. It may reach beyond the edges, where there is nothing. */
export type Area = readonly [number, number, number, number];
type Gl = NonNullable<ReturnType<typeof createContext>>;

let opened: Gl | undefined;
const programs = new Map<string, WebGLProgram>();

const sources = new Map<string, string>();
/** A program kept in `shaders`. */
export const shaderAt = (path: string): string => sources.get(path) ?? sources.set(path, readFileSync(new URL(`./shaders/${path}`, import.meta.url), 'utf8')).get(path)!;

const VERTEX = 'attribute vec2 corner;varying vec2 vTextureCoord;void main(){vTextureCoord=vec2(corner.x*.5+.5,corner.y*.5+.5);gl_Position=vec4(corner,0.,1.);}';

function open(): Gl {
  if (opened) return opened;
  const gl = createContext(64, 64, { preserveDrawingBuffer: true, antialias: false });
  if (!gl) throw Error('Máy này không mở được WebGL, nên không vẽ được hiệu ứng cần nó');
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [what, how] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, what, how);
  return (opened = gl);
}

function programOf(gl: Gl, fragment: string): WebGLProgram {
  const found = programs.get(fragment);
  if (found) return found;
  const program = gl.createProgram()!;
  // Canvases hold colours as they are, programs give them back times how solid they are.
  const whole = `precision highp float;\n${fragment.replace(/void\s+main\s*\(\s*(void)?\s*\)/, 'void shade()')}\nvoid main(){shade();vec4 c=clamp(gl_FragColor,0.,1.);gl_FragColor=c.a>0.?vec4(min(c.rgb/c.a,1.),c.a):vec4(0.);}`;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, whole]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(`Hiệu ứng không dịch được: ${gl.getShaderInfoLog(shader)}`);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'corner');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(`Hiệu ứng không ghép được: ${gl.getProgramInfoLog(program)}`);
  programs.set(fragment, program);
  return program;
}

/** What a program makes of part of a layer, as a canvas of that part's size. The part is `uSampler`, its size is in `filterArea`, `filterClamp` and `dimensions`. */
export function shaded(layer: Canvas, [left, top, width, height]: Area, fragment: string, uniforms: Record<string, Uniform>): Canvas {
  const gl = open(), part = createCanvas(width, height);
  part.getContext('2d').drawImage(layer, -left, -top);
  gl.getExtension('STACKGL_resize_drawingbuffer').resize(width, height);
  gl.viewport(0, 0, width, height);
  const program = programOf(gl, fragment);
  gl.useProgram(program);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(part.data()));
  const all: Record<string, Uniform> = { uSampler: { int: 0 }, filterArea: [width, height, 0, 0], filterClamp: [0.5 / width, 0.5 / height, 1 - 0.5 / width, 1 - 0.5 / height], dimensions: [width, height], ...uniforms };
  for (const [name, value] of Object.entries(all)) {
    const at = gl.getUniformLocation(program, name) ?? gl.getUniformLocation(program, `${name}[0]`);
    if (!at) continue;
    if (typeof value === 'number') gl.uniform1f(at, value);
    else if (typeof value === 'boolean') gl.uniform1i(at, value ? 1 : 0);
    else if ('int' in value) gl.uniform1i(at, value.int);
    else if (value.length === 9) gl.uniform1fv(at, value as number[]);
    else gl[`uniform${value.length as 2 | 3 | 4}fv`](at, value as number[]);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const pixels = new Uint8Array(4 * width * height), image = part.getContext('2d').createImageData(width, height);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  image.data.set(pixels);
  part.getContext('2d').putImageData(image, 0, 0);
  return part;
}

/** A layer with part of it put in place of what was there. */
export function patched(layer: Canvas, [left, top, width, height]: Area, part: Canvas): Canvas {
  const canvas = createCanvas(layer.width, layer.height), ctx = canvas.getContext('2d');
  ctx.drawImage(layer, 0, 0);
  ctx.clearRect(left, top, width, height);
  ctx.drawImage(part, left, top);
  return canvas;
}
