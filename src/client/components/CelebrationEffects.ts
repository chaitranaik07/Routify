import { useState, useEffect } from 'react';

export function triggerConfetti() {
  const container = document.createElement('div');
  container.className = 'confetti-container';
  document.body.appendChild(container);

  const colors = ['#8B7CFF', '#48BFFF', '#39D6A0', '#FFB85C', '#FF647C'];
  for (let i = 0; i < 48; i++) {
    const piece = document.createElement('div');
    piece.className = 'confetti-piece';
    piece.style.left = `${Math.random() * 100}vw`;
    piece.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
    piece.style.animationDelay = `${Math.random() * 0.4}s`;
    piece.style.transform = `scale(${Math.random() * 0.8 + 0.4}) rotate(${Math.random() * 360}deg)`;
    container.appendChild(piece);
  }

  window.setTimeout(() => {
    container.remove();
  }, 2800);
}

export function triggerHaptic() {
  try {
    if (typeof window !== 'undefined' && 'navigator' in window && 'vibrate' in navigator) {
      navigator.vibrate(40);
    }
  } catch {
    // Ignore unsupported
  }
}
