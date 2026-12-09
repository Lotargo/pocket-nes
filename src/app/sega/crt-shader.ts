export const CRT_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Authentic 16-bit CRT shader:
 * - Subtle barrel curvature with smooth bezel edge falloff
 * - 224p beam-modulated scanlines
 * - 5-tap phosphor bloom / halation on bright pixels
 * - Subtle RGB aperture-grille subpixel mask
 * - Gentle corner vignette
 */
export const CRT_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  uniform sampler2D uMap;
  uniform vec2 uResolution;
  uniform float uCrtEnabled;
  uniform float uFlipY;
  varying vec2 vUv;

  vec2 curveCrtUv(vec2 uv) {
    vec2 centered = uv * 2.0 - 1.0;
    vec2 offset = abs(centered.yx) / vec2(6.2, 5.4);
    centered = centered + centered * offset * offset;
    return centered * 0.5 + 0.5;
  }

  vec3 sampleScreen(vec2 uv) {
    vec2 texUv = vec2(uv.x, mix(uv.y, 1.0 - uv.y, uFlipY));
    return texture2D(uMap, texUv).rgb;
  }

  void main() {
    if (uCrtEnabled < 0.5) {
      gl_FragColor = vec4(sampleScreen(vUv), 1.0);
      return;
    }

    vec2 uv = curveCrtUv(vUv);

    // Smooth anti-aliased edge mask outside curved glass bounds
    vec2 edge = smoothstep(vec2(0.0), vec2(0.006), uv) *
                smoothstep(vec2(0.0), vec2(0.006), 1.0 - uv);
    float inside = edge.x * edge.y;
    if (inside <= 0.001) {
      gl_FragColor = vec4(0.012, 0.014, 0.018, 1.0);
      return;
    }

    vec3 base = sampleScreen(uv);

    // Subtle 5-tap phosphor halation / bloom on bright pixels
    vec2 texel = 1.6 / max(uResolution, vec2(320.0, 224.0));
    vec3 blur = (
      sampleScreen(clamp(uv + vec2(texel.x, 0.0), 0.002, 0.998)) +
      sampleScreen(clamp(uv - vec2(texel.x, 0.0), 0.002, 0.998)) +
      sampleScreen(clamp(uv + vec2(0.0, texel.y), 0.002, 0.998)) +
      sampleScreen(clamp(uv - vec2(0.0, texel.y), 0.002, 0.998))
    ) * 0.25;
    vec3 glow = max(blur - vec3(0.22), vec3(0.0)) * 0.34;

    vec3 color = base + glow;

    // 224p beam-modulated horizontal scanlines
    float lum = dot(color, vec3(0.299, 0.587, 0.114));
    float scanPhase = fract(uv.y * 224.0) - 0.5;
    float scanCurve = exp(-scanPhase * scanPhase * 9.0);
    float scanDark = mix(0.74, 0.94, lum);
    float scanWeight = mix(scanDark, 1.14, scanCurve);
    color *= scanWeight;

    // Subtle RGB phosphor aperture grille subpixel mask
    float subpixel = mod(gl_FragCoord.x, 3.0);
    vec3 mask = vec3(0.95, 0.95, 0.95);
    if (subpixel < 1.0) {
      mask = vec3(1.06, 0.93, 0.93);
    } else if (subpixel < 2.0) {
      mask = vec3(0.93, 1.06, 0.93);
    } else {
      mask = vec3(0.93, 0.93, 1.06);
    }
    color *= mix(vec3(1.0), mask, 0.55);

    // Brightness compensation + soft CRT glass corner vignette
    vec2 vigCoord = uv * (1.0 - uv);
    float vignette = clamp(pow(vigCoord.x * vigCoord.y * 16.0, 0.14), 0.72, 1.0);
    color *= 1.14 * vignette * inside;

    gl_FragColor = vec4(color, 1.0);
  }
`;

export const FULLSCREEN_CRT_VERTEX_SHADER = /* glsl */ `
  attribute vec2 aPosition;
  varying vec2 vUv;
  void main() {
    vUv = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

/**
 * Lightweight standalone WebGL1 runner for Fullscreen CRT shader overlay.
 */
export class FullscreenCrtGlRenderer {
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private buffer: WebGLBuffer | null = null;
  private uMapLoc: WebGLUniformLocation | null = null;
  private uResLoc: WebGLUniformLocation | null = null;
  private uCrtLoc: WebGLUniformLocation | null = null;
  private uFlipLoc: WebGLUniformLocation | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.init();
  }

  private compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Shader creation failed');
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader) ?? 'Shader compile error';
      gl.deleteShader(shader);
      throw new Error(info);
    }
    return shader;
  }

  private init(): void {
    const gl = this.canvas.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) return;

    const vs = this.compile(gl, gl.VERTEX_SHADER, FULLSCREEN_CRT_VERTEX_SHADER);
    const fs = this.compile(gl, gl.FRAGMENT_SHADER, CRT_FRAGMENT_SHADER);
    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(prog, 'aPosition');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    this.gl = gl;
    this.program = prog;
    this.buffer = buf;
    this.texture = tex;
    this.uMapLoc = gl.getUniformLocation(prog, 'uMap');
    this.uResLoc = gl.getUniformLocation(prog, 'uResolution');
    this.uCrtLoc = gl.getUniformLocation(prog, 'uCrtEnabled');
    this.uFlipLoc = gl.getUniformLocation(prog, 'uFlipY');
  }

  isReady(): boolean {
    return this.gl !== null && this.program !== null;
  }

  render(sourceCanvas: HTMLCanvasElement, width: number, height: number): void {
    const gl = this.gl;
    if (!gl || !this.program || !this.texture) return;

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);

    gl.uniform1i(this.uMapLoc, 0);
    gl.uniform2f(this.uResLoc, width, height);
    gl.uniform1f(this.uCrtLoc, 1.0);
    gl.uniform1f(this.uFlipLoc, 0.0);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose(): void {
    const gl = this.gl;
    if (!gl) return;
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.buffer) gl.deleteBuffer(this.buffer);
    if (this.program) gl.deleteProgram(this.program);
    this.gl = null;
    this.program = null;
    this.texture = null;
    this.buffer = null;
  }
}
