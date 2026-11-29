"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { formatUSDDisplay, toUSD } from "@/lib/utils";

interface FinancialOrbitSceneProps {
  incomeINR: number;
  expensesINR: number;
  activeLoans: number;
}

/**
 * A dependency-free WebGL scene for FinTracker's overview.
 *
 * The sphere and orbital paths are ray-marched in a fragment shader, so this
 * is a real GPU-rendered 3D scene rather than a static illustration. Pointer
 * movement subtly changes the camera orientation; reduced-motion users receive
 * a single composed frame and devices without WebGL get a CSS fallback.
 */
export function FinancialOrbitScene({ incomeINR, expensesINR, activeLoans }: FinancialOrbitSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
    if (!gl) {
      setWebglUnavailable(true);
      return;
    }

    const vertexSource = `
      attribute vec2 aPosition;
      varying vec2 vUv;
      void main() {
        vUv = aPosition * 0.5 + 0.5;
        gl_Position = vec4(aPosition, 0.0, 1.0);
      }
    `;

    const fragmentSource = `
      precision highp float;
      varying vec2 vUv;
      uniform vec2 uResolution;
      uniform float uTime;
      uniform vec2 uPointer;

      mat2 rotate2d(float a) {
        float s = sin(a), c = cos(a);
        return mat2(c, -s, s, c);
      }

      float sphereDistance(vec3 p, float radius) {
        return length(p) - radius;
      }

      float torusDistance(vec3 p, vec2 torus) {
        return length(vec2(length(p.xz) - torus.x, p.y)) - torus.y;
      }

      vec2 sceneDistance(vec3 p) {
        p.xz = rotate2d(uTime * 0.10 + uPointer.x * 0.18) * p.xz;
        p.xy = rotate2d(0.22 + uPointer.y * 0.12) * p.xy;

        float core = sphereDistance(p, 0.68);
        vec3 ringA = p;
        ringA.xy = rotate2d(1.13) * ringA.xy;
        float orbitA = torusDistance(ringA, vec2(1.02, 0.012));

        vec3 ringB = p;
        ringB.xy = rotate2d(-0.86) * ringB.xy;
        ringB.yz = rotate2d(0.28) * ringB.yz;
        float orbitB = torusDistance(ringB, vec2(1.20, 0.008));

        vec3 ringC = p;
        ringC.xz = rotate2d(1.42) * ringC.xz;
        float orbitC = torusDistance(ringC, vec2(0.92, 0.006));

        float d = core;
        float material = 1.0;
        if (orbitA < d) { d = orbitA; material = 2.0; }
        if (orbitB < d) { d = orbitB; material = 3.0; }
        if (orbitC < d) { d = orbitC; material = 4.0; }
        return vec2(d, material);
      }

      vec3 normalAt(vec3 p) {
        vec2 e = vec2(0.0015, 0.0);
        return normalize(vec3(
          sceneDistance(p + e.xyy).x - sceneDistance(p - e.xyy).x,
          sceneDistance(p + e.yxy).x - sceneDistance(p - e.yxy).x,
          sceneDistance(p + e.yyx).x - sceneDistance(p - e.yyx).x
        ));
      }

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
        vec3 ro = vec3(0.0, 0.0, 3.55);
        vec3 rd = normalize(vec3(uv.x, uv.y, -1.9));
        ro.x += uPointer.x * 0.10;
        ro.y -= uPointer.y * 0.08;

        float t = 0.0;
        float material = 0.0;
        bool hit = false;
        for (int i = 0; i < 78; i++) {
          vec3 p = ro + rd * t;
          vec2 result = sceneDistance(p);
          if (result.x < 0.0018) {
            material = result.y;
            hit = true;
            break;
          }
          t += result.x * 0.82;
          if (t > 6.0) break;
        }

        vec3 color = vec3(0.018, 0.035, 0.052);
        float vignette = 1.0 - smoothstep(0.12, 1.18, length(uv));
        color += vec3(0.018, 0.075, 0.085) * vignette * 0.55;
        float halo = exp(-length(uv - vec2(0.12, 0.06)) * 2.8);
        color += vec3(0.12, 0.24, 0.10) * halo * 0.12;

        if (hit) {
          vec3 p = ro + rd * t;
          vec3 n = normalAt(p);
          vec3 lightA = normalize(vec3(-0.65, 0.8, 1.1));
          vec3 lightB = normalize(vec3(0.9, -0.4, 0.6));
          vec3 viewDir = normalize(ro - p);
          float diffuse = max(dot(n, lightA), 0.0);
          float fill = max(dot(n, lightB), 0.0);
          float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
          float specular = pow(max(dot(reflect(-lightA, n), viewDir), 0.0), 34.0);

          vec3 base = vec3(0.29, 0.48, 0.20);
          if (material > 1.5 && material < 2.5) base = vec3(0.30, 0.84, 0.88);
          if (material > 2.5 && material < 3.5) base = vec3(0.75, 0.92, 0.39);
          if (material > 3.5) base = vec3(0.20, 0.55, 0.63);

          if (material < 1.5) {
            float bands = 0.5 + 0.5 * sin(p.y * 22.0 + sin(p.x * 9.0) * 2.0);
            base *= 0.82 + bands * 0.18;
            base = mix(base, vec3(0.78, 0.94, 0.48), smoothstep(0.35, 0.95, fresnel) * 0.42);
          }

          color = base * (0.22 + diffuse * 0.88 + fill * 0.18);
          color += vec3(0.58, 0.94, 0.56) * specular * 0.8;
          color += vec3(0.20, 0.75, 0.76) * fresnel * 0.28;
          color += base * (1.0 - smoothstep(0.0, 1.2, t)) * 0.16;
        }

        float star = step(0.9984, hash(floor(gl_FragCoord.xy * 0.42)));
        color += vec3(0.34, 0.64, 0.68) * star * vignette * 0.22;
        color *= 0.78 + 0.22 * vignette;
        gl_FragColor = vec4(color, 1.0);
      }
    `;

    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error("FinTracker WebGL shader compilation failed:", gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vertex = compile(gl.VERTEX_SHADER, vertexSource);
    const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
    if (!vertex || !fragment) {
      setWebglUnavailable(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setWebglUnavailable(true);
      return;
    }
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error("FinTracker WebGL program link failed:", gl.getProgramInfoLog(program));
      setWebglUnavailable(true);
      return;
    }

    gl.useProgram(program);
    const buffer = gl.createBuffer();
    if (!buffer) {
      setWebglUnavailable(true);
      return;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "aPosition");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const resolutionLocation = gl.getUniformLocation(program, "uResolution");
    const timeLocation = gl.getUniformLocation(program, "uTime");
    const pointerLocation = gl.getUniformLocation(program, "uPointer");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const startTime = performance.now();
    let frame = 0;
    let disposed = false;

    const resize = () => {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.6);
      const width = Math.max(1, Math.floor(canvas.clientWidth * pixelRatio));
      const height = Math.max(1, Math.floor(canvas.clientHeight * pixelRatio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.uniform2f(resolutionLocation, width, height);
    };

    const draw = (now: number) => {
      if (disposed) return;
      resize();
      gl.uniform1f(timeLocation, reducedMotion ? 0.0 : (now - startTime) / 1000);
      gl.uniform2f(pointerLocation, pointerRef.current.x, pointerRef.current.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!reducedMotion) frame = window.requestAnimationFrame(draw);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener("resize", resize);
    resize();
    frame = window.requestAnimationFrame(draw);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
    };
  }, []);

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    pointerRef.current = {
      x: Math.max(-1, Math.min(1, ((event.clientX - bounds.left) / bounds.width - 0.5) * 2)),
      y: Math.max(-1, Math.min(1, ((event.clientY - bounds.top) / bounds.height - 0.5) * 2)),
    };
  };

  const handlePointerLeave = () => { pointerRef.current = { x: 0, y: 0 }; };

  return (
    <div className="ft-orbital-stage">
      {webglUnavailable ? (
        <div className="ft-orbital-fallback"><div className="ft-orb-core"/><div className="ft-orbit ft-orbit-one"/><div className="ft-orbit ft-orbit-two"/></div>
      ) : (
        <canvas ref={canvasRef} className="ft-orbit-canvas" aria-label="Interactive 3D financial visualization" onPointerMove={handlePointerMove} onPointerLeave={handlePointerLeave}/>
      )}
      <div className="ft-scene-label ft-scene-label-a">INCOME<strong>{formatUSDDisplay(toUSD(incomeINR, "INR"))}</strong></div>
      <div className="ft-scene-label ft-scene-label-b">THIS MONTH<strong>{new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(expensesINR)}</strong></div>
      <div className="ft-scene-label ft-scene-label-c">ACTIVE LOANS<strong>{activeLoans}</strong></div>
    </div>
  );
}
