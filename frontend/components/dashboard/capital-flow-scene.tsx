"use client";

/**
 * Capital Flow — an interactive, data-driven 3D instrument for the overview.
 *
 * The scene is intentionally architectural rather than decorative: four
 * precision-machined columns represent real income, spending, transfers, and
 * outstanding debt. Their heights are normalized from the authenticated
 * account's actual values. Labels and monetary values stay in accessible DOM.
 *
 * WebGL is progressive enhancement. A static isometric SVG communicates the
 * same relationships when WebGL is unavailable or reduced motion is enabled.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { formatCurrency } from "@/lib/utils";

interface CapitalFlowSceneProps {
  income: number;
  expenses: number;
  transfers: number;
  debt: number;
  currency: string;
}

type Metric = {
  label: string;
  value: number;
  color: [number, number, number];
};

function createBox(
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  color: [number, number, number],
) {
  const x0 = cx - sx / 2, x1 = cx + sx / 2;
  const y0 = cy - sy / 2, y1 = cy + sy / 2;
  const z0 = cz - sz / 2, z1 = cz + sz / 2;
  const faces: Array<{ points: number[][]; normal: number[]; tint: number }> = [
    { points: [[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]], normal: [0,0,1], tint: 1 },
    { points: [[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]], normal: [0,0,-1], tint: .72 },
    { points: [[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]], normal: [-1,0,0], tint: .8 },
    { points: [[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]], normal: [1,0,0], tint: .9 },
    { points: [[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]], normal: [0,1,0], tint: 1.24 },
    { points: [[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]], normal: [0,-1,0], tint: .58 },
  ];
  const vertices: number[] = [];
  const indices = [0,1,2,0,2,3];
  for (const face of faces) {
    const shaded = color.map((channel) => Math.min(1, channel * face.tint));
    for (const index of indices) {
      vertices.push(...face.points[index], ...face.normal, ...shaded);
    }
  }
  return vertices;
}

function createFlowTube(
  points: Array<[number, number, number]>,
  radius: number,
  color: [number, number, number],
) {
  const vertices: number[] = [];
  const sides = 9;
  const normalize = (vector: number[]) => {
    const length = Math.hypot(...vector) || 1;
    return vector.map((value) => value / length);
  };
  const cross = (a: number[], b: number[]) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const addVertex = (point: number[], normal: number[]) => {
    vertices.push(...point, ...normal, ...color);
  };

  for (let segment = 0; segment < points.length - 1; segment++) {
    const start = points[segment];
    const end = points[segment + 1];
    const tangent = normalize(end.map((value, axis) => value - start[axis]));
    const reference = Math.abs(tangent[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const axis = normalize(cross(tangent, reference));
    const bitangent = normalize(cross(tangent, axis));

    for (let side = 0; side < sides; side++) {
      const angleA = (side / sides) * Math.PI * 2;
      const angleB = ((side + 1) / sides) * Math.PI * 2;
      const normalA = normalize(axis.map((value, index) => value * Math.cos(angleA) + bitangent[index] * Math.sin(angleA)));
      const normalB = normalize(axis.map((value, index) => value * Math.cos(angleB) + bitangent[index] * Math.sin(angleB)));
      const startA = start.map((value, index) => value + normalA[index] * radius);
      const endA = end.map((value, index) => value + normalA[index] * radius);
      const endB = end.map((value, index) => value + normalB[index] * radius);
      const startB = start.map((value, index) => value + normalB[index] * radius);

      addVertex(startA, normalA); addVertex(endA, normalA); addVertex(endB, normalB);
      addVertex(startA, normalA); addVertex(endB, normalB); addVertex(startB, normalB);
    }
  }
  return vertices;
}

const vertexShader = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform float uRotateX;
uniform float uRotateY;
uniform float uAspect;
uniform float uTime;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vPosition;
void main() {
  float cy = cos(uRotateY), sy = sin(uRotateY);
  float cx = cos(uRotateX), sx = sin(uRotateX);
  mat3 rotateY = mat3(cy,0.0,-sy, 0.0,1.0,0.0, sy,0.0,cy);
  mat3 rotateX = mat3(1.0,0.0,0.0, 0.0,cx,sx, 0.0,-sx,cx);
  mat3 rotation = rotateX * rotateY;
  vec3 p = rotation * aPosition;
  vec3 n = normalize(rotation * aNormal);
  float depth = 5.15 - p.z;
  float focal = 2.35;
  gl_Position = vec4(p.x * focal / (depth * uAspect), p.y * focal / depth, (5.15 - depth) / 5.0, 1.0);
  vColor = aColor;
  vNormal = n;
  vPosition = p;
}
`;

const fragmentShader = `
precision highp float;
uniform float uTime;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vPosition;
void main() {
  vec3 normal = normalize(vNormal);
  vec3 lightDirection = normalize(vec3(-0.42 + 0.055 * sin(uTime * 0.22), 0.82, 0.68));
  float diffuse = max(dot(normal, lightDirection), 0.0);
  vec3 viewDirection = normalize(vec3(0.0, 1.4, 5.0) - vPosition);
  vec3 halfDirection = normalize(lightDirection + viewDirection);
  float specular = pow(max(dot(normal, halfDirection), 0.0), 38.0) * 0.34;
  float rim = pow(1.0 - max(dot(normal, viewDirection), 0.0), 2.0) * 0.12;
  vec3 color = vColor * (0.48 + diffuse * 0.62) + vec3(specular + rim);
  gl_FragColor = vec4(color, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("WebGL shader allocation failed.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || "WebGL shader compilation failed.";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function buildGeometry(metrics: Metric[]) {
  const values = metrics.map((metric) => Math.max(0, metric.value));
  const maximum = Math.max(...values, 1);
  const positions = [-1.32, -0.44, 0.44, 1.32];
  const vertices: number[] = [];
  // A single low-profile chassis anchors the instrument in physical space.
  vertices.push(...createBox(0, -0.57, 0, 3.72, 0.14, 1.28, [0.27, 0.31, 0.38]));
  const connectorPoints: Array<[number, number, number]> = [];
  metrics.forEach((metric, index) => {
    const height = values[index] === 0 ? 0.025 : 0.24 + (values[index] / maximum) * 1.34;
    const x = positions[index];
    vertices.push(...createBox(x, -0.50 + height / 2, 0, 0.48, height, 0.48, metric.color));
    // The top cap is a separate machined surface with a clean specular edge.
    vertices.push(...createBox(x, -0.50 + height, 0, 0.50, 0.035, 0.50, [
      Math.min(1, metric.color[0] * 1.16),
      Math.min(1, metric.color[1] * 1.16),
      Math.min(1, metric.color[2] * 1.16),
    ]));
    connectorPoints.push([x, -0.50 + height + 0.12, 0.28]);
  });
  // A narrow, rounded optical rail links the tops of the real data columns.
  vertices.push(...createFlowTube(connectorPoints, 0.018, [0.56, 0.68, 0.9]));
  return { surfaces: new Float32Array(vertices) };
}

function StaticInstrument({ metrics }: { metrics: Metric[] }) {
  const maximum = Math.max(...metrics.map((metric) => metric.value), 1);
  const xs = [116, 220, 324, 428];
  const baseline = 222;
  return (
    <svg className="ft-flow-static" viewBox="0 0 540 310" role="img" aria-label="Isometric comparison of income, expenses, transfers, and outstanding debt">
      <defs>
        <linearGradient id="ft-flow-platform" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f9fbff" stopOpacity=".9" />
          <stop offset="1" stopColor="#7f91aa" stopOpacity=".28" />
        </linearGradient>
        {metrics.map((metric, index) => (
          <linearGradient key={metric.label} id={`ft-flow-${index}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={`rgb(${metric.color.map((v) => Math.round(v * 255)).join(",")})`} />
            <stop offset="1" stopColor={`rgb(${metric.color.map((v) => Math.round(v * 190)).join(",")})`} />
          </linearGradient>
        ))}
      </defs>
      <polygon points="56,205 362,205 490,132 184,132" fill="url(#ft-flow-platform)" stroke="currentColor" strokeOpacity=".16" />
      <polygon points="56,205 362,205 362,220 56,220" fill="#78879a" fillOpacity=".18" />
      <polygon points="362,205 490,132 490,147 362,220" fill="#526176" fillOpacity=".22" />
      {metrics.map((metric, index) => {
        const height = metric.value === 0 ? 2 : 24 + (metric.value / maximum) * 116;
        const x = xs[index];
        const top = baseline - height;
        return (
          <g key={metric.label}>
            <polygon points={`${x},${top} ${x+38},${top-22} ${x+56},${top-12} ${x+18},${top+10}`} fill={`url(#ft-flow-${index})`} stroke="white" strokeOpacity=".45" />
            <polygon points={`${x+38},${top-22} ${x+56},${top-12} ${x+56},${baseline-12} ${x+38},${baseline-22}`} fill={`url(#ft-flow-${index})`} opacity=".72" />
            <polygon points={`${x},${top} ${x+38},${top-22} ${x+38},${baseline-22} ${x},${baseline}`} fill={`url(#ft-flow-${index})`} opacity=".9" />
          </g>
        );
      })}
      <path d="M105 92 C190 44 322 52 433 96" fill="none" stroke="#6d91df" strokeWidth="1.5" strokeOpacity=".55" strokeDasharray="3 8" />
      <circle cx="105" cy="92" r="4" fill="#6d91df" />
      <circle cx="433" cy="96" r="4" fill="#6d91df" />
    </svg>
  );
}

export function CapitalFlowScene({ income, expenses, transfers, debt, currency }: CapitalFlowSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<number | null>(null);
  const [fallback, setFallback] = useState(false);
  const metrics = useMemo<Metric[]>(() => [
    { label: "Income · month", value: income, color: [0.36, 0.56, 0.92] },
    { label: "Spending · month", value: expenses, color: [0.83, 0.49, 0.37] },
    { label: "Completed transfers · month", value: transfers, color: [0.36, 0.67, 0.58] },
    { label: "Outstanding debt · current", value: debt, color: [0.62, 0.57, 0.78] },
  ], [income, expenses, transfers, debt]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setFallback(true);
      return;
    }
    let gl: WebGLRenderingContext | null = null;
    let program: WebGLProgram | null = null;
    let surfaceBuffer: WebGLBuffer | null = null;
    let observer: IntersectionObserver | null = null;
    let visible = true;
    let currentX = 0;
    let currentY = 0;
    // Scroll response uses a damped spring so the instrument follows the page
    // with a little physical inertia instead of snapping to the scroll offset.
    let scrollPosition = 0;
    let scrollVelocity = 0;
    let previousFrameTime = performance.now();
    let startTime = previousFrameTime;

    try {
      gl = canvas.getContext("webgl", { alpha: true, antialias: true, powerPreference: "low-power" });
      if (!gl) throw new Error("WebGL is unavailable.");
      const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexShader);
      const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentShader);
      program = gl.createProgram();
      if (!program) throw new Error("WebGL program allocation failed.");
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "WebGL program link failed.");
      gl.useProgram(program);

      const geometry = buildGeometry(metrics);
      surfaceBuffer = gl.createBuffer();
      if (!surfaceBuffer) throw new Error("WebGL buffer allocation failed.");
      gl.bindBuffer(gl.ARRAY_BUFFER, surfaceBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, geometry.surfaces, gl.STATIC_DRAW);

      const stride = 9 * Float32Array.BYTES_PER_ELEMENT;
      const position = gl.getAttribLocation(program, "aPosition");
      const normal = gl.getAttribLocation(program, "aNormal");
      const color = gl.getAttribLocation(program, "aColor");
      const rotateX = gl.getUniformLocation(program, "uRotateX");
      const rotateY = gl.getUniformLocation(program, "uRotateY");
      const aspect = gl.getUniformLocation(program, "uAspect");
      const time = gl.getUniformLocation(program, "uTime");

      const draw = (timestamp: number) => {
        if (!gl || !program || !visible || document.hidden) { frameRef.current = null; return; }
        const rect = canvas.getBoundingClientRect();
        const frameDelta = Math.min((timestamp - previousFrameTime) / 1000, 0.05);
        previousFrameTime = timestamp;
        const scrollProgress = Math.min(1, Math.max(0,
          (window.innerHeight - rect.top) / (window.innerHeight + rect.height)
        ));
        const scrollTarget = scrollProgress - 0.5;
        const springAcceleration = (scrollTarget - scrollPosition) * 42 - scrollVelocity * 13;
        scrollVelocity += springAcceleration * frameDelta;
        scrollPosition += scrollVelocity * frameDelta;
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
        const width = Math.max(1, Math.round(rect.width * pixelRatio));
        const height = Math.max(1, Math.round(rect.height * pixelRatio));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        gl.viewport(0, 0, width, height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        const pointerX = Number(canvas.dataset.pointerX ?? 0);
        const pointerY = Number(canvas.dataset.pointerY ?? 0);
        currentX += (pointerY * 0.13 - currentX) * 0.055;
        currentY += (pointerX * 0.16 - currentY) * 0.055;
        // Pointer tilt and scroll spring are deliberately bounded to a few
        // degrees; financial values remain legible while the scene responds.
        gl.uniform1f(rotateX, 0.62 + currentX + scrollPosition * 0.09);
        gl.uniform1f(rotateY, -0.12 + currentY + scrollPosition * 0.14
          + Math.sin((timestamp - startTime) * 0.00012) * 0.018);
        gl.uniform1f(aspect, width / height);
        gl.uniform1f(time, (timestamp - startTime) / 1000);

        const bindAttributes = (buffer: WebGLBuffer) => {
          gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
          gl!.enableVertexAttribArray(position);
          gl!.vertexAttribPointer(position, 3, gl!.FLOAT, false, stride, 0);
          gl!.enableVertexAttribArray(normal);
          gl!.vertexAttribPointer(normal, 3, gl!.FLOAT, false, stride, 3 * Float32Array.BYTES_PER_ELEMENT);
          gl!.enableVertexAttribArray(color);
          gl!.vertexAttribPointer(color, 3, gl!.FLOAT, false, stride, 6 * Float32Array.BYTES_PER_ELEMENT);
        };
        bindAttributes(surfaceBuffer!);
        gl.drawArrays(gl.TRIANGLES, 0, geometry.surfaces.length / 9);
        if (!reducedMotion) frameRef.current = requestAnimationFrame(draw);
      };

      const resize = () => {
        if (visible && reducedMotion) draw(performance.now());
      };
      observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !reducedMotion && frameRef.current === null) frameRef.current = requestAnimationFrame(draw);
        if (!visible && frameRef.current !== null) {
          cancelAnimationFrame(frameRef.current);
          frameRef.current = null;
        }
        if (visible && reducedMotion) draw(performance.now());
      }, { threshold: 0.05 });
      observer.observe(canvas);
      const onVisibilityChange = () => {
        if (document.hidden && frameRef.current !== null) {
          cancelAnimationFrame(frameRef.current);
          frameRef.current = null;
        } else if (!document.hidden && visible && !reducedMotion && frameRef.current === null) {
          frameRef.current = requestAnimationFrame(draw);
        }
      };
      document.addEventListener("visibilitychange", onVisibilityChange);
      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(canvas);
      if (!reducedMotion) frameRef.current = requestAnimationFrame(draw);
      else draw(performance.now());

      return () => {
        document.removeEventListener("visibilitychange", onVisibilityChange);
        resizeObserver.disconnect();
        observer?.disconnect();
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
        if (surfaceBuffer) gl?.deleteBuffer(surfaceBuffer);
        if (program) gl?.deleteProgram(program);
      };
    } catch (error) {
      console.warn("Capital Flow WebGL scene fell back to its static rendering:", error);
      setFallback(true);
      return () => {
        observer?.disconnect();
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
        if (surfaceBuffer) gl?.deleteBuffer(surfaceBuffer);
        if (program) gl?.deleteProgram(program);
      };
    }
  }, [metrics]);

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType !== "mouse") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    // Pointer state is passed to the WebGL render loop via CSS custom properties
    // and stays intentionally bounded to a few degrees.
    event.currentTarget.dataset.pointerX = String((x - 0.5) * 2);
    event.currentTarget.dataset.pointerY = String((y - 0.5) * 2);
  };

  return (
    <div className={fallback ? "ft-capital-scene is-fallback" : "ft-capital-scene"} role="img" aria-label={`Three-dimensional comparison of monthly income, spending, completed transfers, and current debt in ${currency}`}>
      <div className="ft-capital-scene-light" />
      <div className="ft-capital-model">
        <StaticInstrument metrics={metrics} />
        <canvas
          ref={canvasRef}
          className={fallback ? "ft-capital-canvas is-fallback" : "ft-capital-canvas"}
          aria-hidden="true"
          onPointerMove={handlePointerMove}
          onPointerLeave={(event) => {
            event.currentTarget.dataset.pointerX = "0";
            event.currentTarget.dataset.pointerY = "0";
          }}
        />
      </div>
      <div className="ft-capital-legend">
        {metrics.map((metric) => (
          <div className="ft-capital-legend-item" key={metric.label}>
            <span style={{ backgroundColor: `rgb(${metric.color.map((v) => Math.round(v * 255)).join(",")})` }} />
            {metric.label}
            <strong>{formatCurrency(metric.value, currency)}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
