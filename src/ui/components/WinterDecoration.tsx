import type { CSSProperties } from 'react';
import '../../styles/winter.css';

export function showsWinterDecoration(month: number, day: number) {
  return (month === 12 && day >= 15) || (month === 1 && day <= 14);
}

const lights = ['amber', 'pink', 'mint', 'blue'] as const;

export function WinterDecoration() {
  return (
    <div className="winter-decoration" aria-hidden="true">
      <div className="winter-garland">
        {[0, 1, 2].map((swag) => (
          <span className="winter-wire" key={swag}>
            {lights.map((_, bulb) => (
              <i className={'winter-bulb ' + lights[(swag + bulb) % lights.length]}
                key={bulb} />
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}

export function WinterSnow() {
  return (
    <div className="winter-snow" aria-hidden="true">
      {Array.from({ length: 72 }, (_, i) => <i key={i} style={{
        left: ((i * .61803 + .03) % 1 * 100) + '%',
        '--snow-rest-y': ((i * 38.197) % 100) + '%',
        '--snow-size': (2 + i % 4) + 'px',
        '--snow-alpha': .2 + (i % 5) * .075,
        animationDelay: -(i * 1.37) + 's',
        animationDuration: (12 + i % 7) + 's',
      } as CSSProperties} />)}
    </div>
  );
}
