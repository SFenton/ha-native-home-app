import atmosphere from '../../../contract/corpus/scene/atmosphere.shader?raw';

export const sceneVertex = `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = vec2(p.x, p.y);
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}`;
export const sceneFragment = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUV;
out vec4 fragColor;
uniform vec2 uSize;
uniform float uTime;
uniform int uTo;
uniform int uFrom;
uniform float uMix;
uniform vec3 uTop;
uniform vec3 uBottom;
uniform vec3 uFromTop;
uniform vec3 uFromBottom;
#define float2 vec2
#define float3 vec3
#define float4 vec4
#define atan2 atan
${atmosphere}
void main() { fragColor = vec4(atmosphere(uFrom, uTo, uMix, vUV, uSize, uTime, uFromTop, uFromBottom, uTop, uBottom), 1.0); }`;
