import { sceneFragment, sceneVertex } from '../shared/composition/scene-shader';
import { scenePalette, scenePresets, type ScenePreset } from '../shared/composition/scene';

export class SceneGL {
  private gl: WebGL2RenderingContext | null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private locations = new Map<string, WebGLUniformLocation | null>();
  private lost = false;
  private readonly onLost = (event: Event) => { event.preventDefault(); this.lost = true; };
  private readonly onRestored = () => { this.lost = false; this.build(); };
  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.build();
  }
  private build() {
    const gl = this.gl; if (!gl) return;
    const shader = (type: number, source: string) => { const shader = gl.createShader(type); if (!shader) throw new Error('Scene shader unavailable'); gl.shaderSource(shader, source); gl.compileShader(shader); if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(shader); gl.deleteShader(shader); throw new Error(log ?? 'Scene shader compilation failed'); } return shader; };
    const vertex = shader(gl.VERTEX_SHADER, sceneVertex), fragment = shader(gl.FRAGMENT_SHADER, sceneFragment);
    const program = gl.createProgram(); if (!program) throw new Error('Scene program unavailable');
    gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program); gl.deleteShader(vertex); gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); throw new Error(gl.getProgramInfoLog(program) ?? 'Scene shader link failed'); }
    this.program = program; this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    for (const name of ['uSize', 'uTime', 'uTo', 'uFrom', 'uMix', 'uTop', 'uBottom', 'uFromTop', 'uFromBottom']) this.locations.set(name, gl.getUniformLocation(program, name));
  }
  draw(time: number, preset: ScenePreset, from: ScenePreset, mix: number, contrast = false): boolean {
    const gl = this.gl; if (!gl || !this.program || this.lost) return false;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2))), height = Math.max(1, Math.round(this.canvas.clientHeight * Math.min(window.devicePixelRatio || 1, 2)));
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
    gl.viewport(0, 0, width, height); gl.useProgram(this.program); gl.bindVertexArray(this.vao);
    const uniform = (name: string) => this.locations.get(name) ?? null;
    gl.uniform2f(uniform('uSize'), width, height); gl.uniform1f(uniform('uTime'), time);
    gl.uniform1i(uniform('uTo'), scenePresets.indexOf(preset)); gl.uniform1i(uniform('uFrom'), scenePresets.indexOf(from)); gl.uniform1f(uniform('uMix'), mix);
    const palette = scenePalette(preset, contrast), previous = scenePalette(from, contrast);
    gl.uniform3fv(uniform('uTop'), palette.top.map(value => value / 255)); gl.uniform3fv(uniform('uBottom'), palette.bottom.map(value => value / 255));
    gl.uniform3fv(uniform('uFromTop'), previous.top.map(value => value / 255)); gl.uniform3fv(uniform('uFromBottom'), previous.bottom.map(value => value / 255));
    gl.drawArrays(gl.TRIANGLES, 0, 3); return true;
  }
  dispose() { const gl = this.gl; this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onRestored); if (gl) { if (this.program) gl.deleteProgram(this.program); if (this.vao) gl.deleteVertexArray(this.vao); gl.getExtension('WEBGL_lose_context')?.loseContext(); } this.gl = null; }
}
