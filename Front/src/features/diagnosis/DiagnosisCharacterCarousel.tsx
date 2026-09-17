import { useEffect, useState } from 'react';

import apeFamiliar from '@/assets/diagnosis/results/ape-familiar.png';
import bullFamiliar from '@/assets/diagnosis/results/bull-familiar.png';
import hamsterFamiliar from '@/assets/diagnosis/results/hamster-familiar.png';
import turtleFamiliar from '@/assets/diagnosis/results/turtle-familiar.png';
import queenAntFamiliar from '@/assets/landing/char-queen-v4.png';
import apeUnFamiliar from '@/assets/diagnosis/results/ape-unfamiliar.png';
import bullUnFamiliar from '@/assets/diagnosis/results/bull-unfamiliar.png';
import hamsterUnFamiliar from '@/assets/diagnosis/results/hamster-unfamiliar.png';
import turtleUnFamiliar from '@/assets/diagnosis/results/turtle-unfamiliar.png';

const characters = [
  { id: 'turtleUF', src: turtleUnFamiliar, alt: 'UF 거북이' },
  { id: 'hamsterUF', src: hamsterUnFamiliar, alt: 'UF 햄스터' },
  { id: 'apeUF', src: apeUnFamiliar, alt: 'UF 유인원' },
  { id: 'bullUF', src: bullUnFamiliar, alt: 'UF 황소' },
  { id: 'turtle', src: turtleFamiliar, alt: 'F 거북이' },
  { id: 'hamster', src: hamsterFamiliar, alt: 'F 햄스터' },
  { id: 'ape', src: apeFamiliar, alt: 'F 유인원' },
  { id: 'bull', src: bullFamiliar, alt: 'F 황소' },
  { id: 'queen', src: queenAntFamiliar, alt: '여왕개미' },
] as const;

export default function DiagnosisCharacterCarousel() {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const reducedMotion = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    );
    let timer: number | undefined;

    function startRotation() {
      window.clearInterval(timer);
      if (!reducedMotion?.matches) {
        // 0.8초마다 다음 캐릭터로 전환한다.
        timer = window.setInterval(() => {
          setActiveIndex((index) => (index + 1) % characters.length);
        }, 800);
      }
    }

    function handleMotionChange() {
      setActiveIndex(0);
      startRotation();
    }

    startRotation();
    reducedMotion?.addEventListener('change', handleMotionChange);
    return () => {
      window.clearInterval(timer);
      reducedMotion?.removeEventListener('change', handleMotionChange);
    };
  }, []);

  return (
    <div
      className="diagnosis-character-carousel"
      aria-label="클라셋 투자 캐릭터"
    >
      <div className="diagnosis-character-carousel__stage">
        {characters.map((character, index) => (
          <img
            key={character.id}
            src={character.src}
            alt={character.alt}
            aria-hidden={index !== activeIndex}
            className="diagnosis-character-carousel__image"
            data-active={index === activeIndex}
          />
        ))}
      </div>
    </div>
  );
}
