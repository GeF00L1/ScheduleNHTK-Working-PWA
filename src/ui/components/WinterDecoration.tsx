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
      <div className="winter-snow">
        {Array.from({ length: 16 }, (_, i) => <i key={i} style={{
          left: ((i + .5) / 16 * 100) + '%',
          '--snow-rest-y': ((i * 38.1) % 100) + '%',
          animationDelay: -(i * 1.62) + 's',
          animationDuration: (6 + i % 4) + 's',
        } as CSSProperties} />)}
      </div>
    </div>
  );
}
