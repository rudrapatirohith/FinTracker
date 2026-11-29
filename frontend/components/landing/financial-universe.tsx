"use client";

/**
 * FinTracker's landing-page hero scene.
 *
 * A small WebGL renderer keeps the visual genuinely dimensional without
 * shipping a large 3D runtime. Scroll progress reshapes the particle field;
 * pointer movement subtly changes the camera. The scene is decorative and
 * never contains fabricated account data.
 */
import { useEffect, useRef } from "react";

type SceneProps = { progress: number };

const vertexShader = `
attribute vec3 aPosition;
uniform float uTime;
uniform float uProgress;
uniform vec2 uPointer;
uniform float uAspect;
varying float vDepth;
varying float vBand;

void main() {
  vec3 p = aPosition;
  float angle = uTime * 0.075 + uProgress * 1.15;
  float c = cos(angle);
  float s = sin(angle);
  p.xz = mat2(c, -s, s, c) * p.xz;

  // The spherical field gradually opens into a layered flow landscape.
  float flow = smoothstep(0.12, 0.92, uProgress);
  float wave = sin(p.x * 5.4 + uTime * 0.25) * 0.11;
  vec3 opened = vec3(p.x * 1.34, p.y * 0.43 + wave, p.z * 0.66);
  p = mix(p, opened, flow);

  float tiltX = uPointer.y * 0.13;
  float tiltY = uPointer.x * 0.18;
  float cy = cos(tiltY), sy = sin(tiltY);
  float cx = cos(tiltX), sx = sin(tiltX);
  p.xz = mat2(cy, -sy, sy, cy) * p.xz;
  p.yz = mat2(cx, -sx, sx, cx) * p.yz;

  float depth = p.z + 2.75;
  vec3 projected = p;
  projected.z = depth;
  gl_Position = vec4(projected.x / uAspect, projected.y, projected.z * 0.12, depth);
  gl_PointSize = clamp((2.1 + (1.0 - abs(aPosition.y)) * 2.4) * (1.0 / depth), 0.8, 4.2);
  vDepth = clamp((p.z + 1.4) / 2.8, 0.0, 1.0);
  vBand = smoothstep(-0.2, 0.9, aPosition.y);
}
`;

const fragmentShader = `
precision mediump float;
uniform float uTime;
varying float vDepth;
varying float vBand;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  float alpha = 1.0 - smoothstep(0.12, 0.5, d);
  vec3 deep = vec3(0.25, 0.48, 0.78);
  vec3 bright = vec3(0.76, 0.94, 0.56);
  vec3 color = mix(deep, bright, vBand * 0.82);
  float pulse = 0.82 + 0.18 * sin(uTime * 0.7 + vDepth * 8.0);
  gl_FragColor = vec4(color * pulse, alpha * (0.36 + vDepth * 0.64));
}
`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Unable to create WebGL shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || "Shader compilation failed.";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

export default function FinancialUniverse({ progress }: SceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef(progress);
  progressRef.current = progress;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true, powerPreference: "low-power" });
    if (!gl) return;

    let program: WebGLProgram | null = null;
    let frame = 0;
    let isVisible = false;
    let width = 1;
    let height = 1;
    let pointerX = 0;
    let pointerY = 0;
    let targetX = 0;
    let targetY = 0;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    try {
      const vertex = compile(gl, gl.VERTEX_SHADER, vertexShader);
      const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentShader);
      program = gl.createProgram();
      if (!program) throw new Error("Unable to create WebGL program.");
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Unable to link WebGL program.");
    } catch {
      return;
    }

    const count = 2100;
    const positions = new Float32Array(count * 3);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i += 1) {
      const y = 1 - (i / (count - 1)) * 2;
      const radius = Math.sqrt(1 - y * y);
      const theta = goldenAngle * i;
      const jitter = 0.91 + ((i * 37) % 17) / 100;
      positions[i * 3] = Math.cos(theta) * radius * jitter * 1.12;
      positions[i * 3 + 1] = y * jitter * 1.12;
      positions[i * 3 + 2] = Math.sin(theta) * radius * jitter * 1.12;
    }

    const buffer = gl.createBuffer();
    if (!buffer) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.useProgram(program);
    const position = gl.getAttribLocation(program, "aPosition");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0);

    const timeLocation = gl.getUniformLocation(program, "uTime");
    const progressLocation = gl.getUniformLocation(program, "uProgress");
    const pointerLocation = gl.getUniformLocation(program, "uPointer");
    const aspectLocation = gl.getUniformLocation(program, "uAspect");

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.65);
      width = Math.max(1, Math.floor(rect.width * dpr));
      height = Math.max(1, Math.floor(rect.height * dpr));
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const onPointer = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      targetY = ((event.clientY - rect.top) / rect.height - 0.5) * -2;
    };
    const onLeave = () => { targetX = 0; targetY = 0; };
    canvas.addEventListener("pointermove", onPointer, { passive: true });
    canvas.addEventListener("pointerleave", onLeave);

    const start = performance.now();
    const draw = (now: number) => {
      if (!isVisible) return;
      const elapsed = (now - start) / 1000;
      pointerX += (targetX - pointerX) * 0.045;
      pointerY += (targetY - pointerY) * 0.045;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.uniform1f(timeLocation, reducedMotion ? 0 : elapsed);
      gl.uniform1f(progressLocation, progressRef.current);
      gl.uniform2f(pointerLocation, pointerX, pointerY);
      gl.uniform1f(aspectLocation, width / Math.max(1, height));
      gl.drawArrays(gl.POINTS, 0, count);
      if (!reducedMotion) frame = requestAnimationFrame(draw);
    };
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (isVisible) {
        if (reducedMotion) draw(start);
        else frame = requestAnimationFrame(draw);
      }
    }, { rootMargin: "120px" });
    visibilityObserver.observe(canvas);

    return () => {
      cancelAnimationFrame(frame);
      visibilityObserver.disconnect();
      observer.disconnect();
      canvas.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("pointerleave", onLeave);
      gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
    };
  }, []);

  return <canvas ref={canvasRef} className="ft-universe-canvas" aria-hidden="true" />;
}
