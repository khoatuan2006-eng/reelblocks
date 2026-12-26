declare module 'gl' {
  export default function createContext(width: number, height: number, options?: WebGLContextAttributes): (WebGLRenderingContext & { getExtension(name: 'STACKGL_resize_drawingbuffer'): { resize(width: number, height: number): void } }) | null;
}
