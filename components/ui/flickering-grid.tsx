import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

// Adapted from Magic UI's Flickering Grid. See public/licenses/magic-ui.txt.
const squareSize = 4;
const cellSize = squareSize + 6;
const frameInterval = 50;
const flickerChance = 0.3 * frameInterval / 1000;

export function FlickeringGrid({ className, maxOpacity = 0.3 }: { className?: string; maxOpacity?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let columns = 0;
    let squares = new Float32Array();
    let scale = 1;
    let visible = false;
    let timer: number | undefined;

    const draw = () => {
      context.clearRect(0, 0, canvas.width / scale, canvas.height / scale);
      for (let index = 0; index < squares.length; index++) {
        context.globalAlpha = squares[index]!;
        const x = (index % columns) * cellSize;
        const y = Math.floor(index / columns) * cellSize;
        context.fillRect(x, y, squareSize, squareSize);
      }
    };

    const paint = () => {
      context.fillStyle = getComputedStyle(canvas).color;
      draw();
    };

    const resize = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      scale = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.ceil(width * scale);
      canvas.height = Math.ceil(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      columns = Math.ceil(width / cellSize);
      squares = Float32Array.from({ length: columns * Math.ceil(height / cellSize) }, () => Math.random() * maxOpacity);
      paint();
    });

    const flicker = () => {
      let changed = false;
      for (let index = 0; index < squares.length; index++) {
        if (Math.random() < flickerChance) {
          squares[index] = Math.random() * maxOpacity;
          changed = true;
        }
      }
      if (changed) draw();
    };

    const updateAnimation = () => {
      const animate = visible && !document.hidden && !motion.matches;
      if (animate && timer === undefined) {
        timer = window.setInterval(flicker, frameInterval);
      } else if (!animate && timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };

    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      updateAnimation();
    });
    const theme = new MutationObserver(paint);

    resize.observe(canvas);
    intersection.observe(canvas);
    theme.observe(document.documentElement, { attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', updateAnimation);
    motion.addEventListener('change', updateAnimation);

    return () => {
      window.clearInterval(timer);
      resize.disconnect();
      intersection.disconnect();
      theme.disconnect();
      document.removeEventListener('visibilitychange', updateAnimation);
      motion.removeEventListener('change', updateAnimation);
    };
  }, [maxOpacity]);

  return <canvas ref={canvasRef} aria-hidden="true" className={cn('pointer-events-none absolute inset-0 size-full', className)} />;
}
