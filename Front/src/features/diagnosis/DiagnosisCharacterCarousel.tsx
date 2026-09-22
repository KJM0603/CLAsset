import { useEffect, useState } from 'react';

import { imageAssets } from '@/assets/imageAssets';
import ResponsiveImage from '@/components/ui/ResponsiveImage';

/** 9번째 여왕개미는 랜딩·학습 개요와 같은 파일이다. manifest 한 곳에서만 정의한다. */
const characters = [
  { id: 'turtleUF', asset: imageAssets.turtleUnfamiliar, alt: 'UF 거북이' },
  { id: 'hamsterUF', asset: imageAssets.hamsterUnfamiliar, alt: 'UF 햄스터' },
  { id: 'apeUF', asset: imageAssets.apeUnfamiliar, alt: 'UF 유인원' },
  { id: 'bullUF', asset: imageAssets.bullUnfamiliar, alt: 'UF 황소' },
  { id: 'turtle', asset: imageAssets.turtleFamiliar, alt: 'F 거북이' },
  { id: 'hamster', asset: imageAssets.hamsterFamiliar, alt: 'F 햄스터' },
  { id: 'ape', asset: imageAssets.apeFamiliar, alt: 'F 유인원' },
  { id: 'bull', asset: imageAssets.bullFamiliar, alt: 'F 황소' },
  { id: 'queen', asset: imageAssets.charQueen, alt: '여왕개미' },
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
          <ResponsiveImage
            key={character.id}
            asset={character.asset}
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
