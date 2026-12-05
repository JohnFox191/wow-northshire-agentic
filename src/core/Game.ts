import * as THREE from 'three';
import { EventBus } from './EventBus';
import { Input } from './Input';
import type { Game as GameContract, System } from '../state/types';
import type { World } from '../world/World';
import type { PlayerAvatar } from '../entities/PlayerAvatar';

const params = new URLSearchParams(location.search);

/** Game facade: renderer, scene, camera, loop, system registry, quality governor. */
export class Game implements GameContract {
  bus = new EventBus();
  input = new Input();
  renderer!: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera!: THREE.PerspectiveCamera;
  world: World | null = null;
  player: PlayerAvatar | null = null;
  quality = { grass: true, fps: 60, lowFx: false };
  aa = params.get('aa') === '1';
  headless = params.get('headless') === '1';
  time = 0;

  private systems: System[] = [];
  private running = false;
  private fpsSamples: number[] = [];

  registerSystem(s: System): void {
    this.systems.push(s);
    if (this.running) s.init?.(this);
  }

  boot(canvas: HTMLCanvasElement): void {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.aa,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // CDP screencast-safe
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.setClearColor(0x8fb8d8, 1);
    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 400);
    this.camera.position.set(0, 12, -30);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    });
    this.input.attach(canvas);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    for (const s of this.systems) s.init?.(this);
    this.bus.emit('game.ready', undefined);
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      this.time += dt;
      this.sampleFps(dt);
      for (const s of this.systems) s.update(dt, this.time);
      this.input.endFrame();
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private sampleFps(dt: number): void {
    if (dt <= 0) return;
    this.fpsSamples.push(1 / dt);
    if (this.fpsSamples.length > 60) this.fpsSamples.shift();
    if (this.fpsSamples.length === 60) {
      const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
      this.quality.fps = Math.round(avg);
      // SwiftShader governor: sustained <9 fps → shed detail
      if (avg < 9 && this.quality.grass) {
        this.quality.grass = false;
        this.quality.lowFx = true;
        this.bus.emit('chat', { channel: 'system', text: 'Auto-quality: reduced (software renderer detected)' });
      }
    }
  }
}
