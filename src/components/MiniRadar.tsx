import React, { useEffect, useRef } from 'react';
import { HALF_L, HALF_W, RadarDot } from '../game/types';

interface MiniRadarProps {
  dots: RadarDot[];
  ballPos: { x: number; z: number };
  homeColor: string;
  awayColor: string;
}

export const MiniRadar: React.FC<MiniRadarProps> = ({ dots, ballPos, homeColor, awayColor }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Subtle dark pitch backing
    ctx.fillStyle = 'rgba(10, 22, 15, 0.72)';
    ctx.fillRect(0, 0, W, H);

    // Pitch lines
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 1;
    ctx.strokeRect(2, 2, W - 4, H - 4);
    ctx.beginPath();
    ctx.moveTo(W / 2, 2);
    ctx.lineTo(W / 2, H - 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 10, 0, Math.PI * 2);
    ctx.stroke();

    const toX = (x: number) => ((x + HALF_L) / (HALF_L * 2)) * (W - 8) + 4;
    const toY = (z: number) => ((z + HALF_W) / (HALF_W * 2)) * (H - 8) + 4;

    // 22 Players
    for (const d of dots) {
      const px = toX(d.x);
      const py = toY(d.z);
      ctx.beginPath();
      ctx.arc(px, py, d.isActive ? 4 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = d.team === 'home' ? homeColor : awayColor;
      ctx.fill();
      if (d.isActive) {
        ctx.strokeStyle = '#FCD116';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Ball
    ctx.beginPath();
    ctx.arc(toX(ballPos.x), toY(ballPos.z), 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  }, [dots, ballPos, homeColor, awayColor]);

  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-10 hidden -translate-x-1/2 sm:block overflow-hidden rounded-md border border-white/20">
      <canvas ref={canvasRef} width={156} height={96} className="block" />
    </div>
  );
};
