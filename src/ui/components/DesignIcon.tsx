import home from '../../assets/ui/home.png';
import schedule from '../../assets/ui/schedule.png';
import teachers from '../../assets/ui/teachers.png';
import settings from '../../assets/ui/settings.png';
import spark from '../../assets/ui/spark.png';
import send from '../../assets/ui/send.png';
import arrow from '../../assets/ui/arrow.png';

const icons = { home, schedule, teachers, settings, spark, send, arrow };

export function DesignIcon({ name, size = 24 }: { name: keyof typeof icons; size?: number }) {
  const mask = `url("${icons[name]}") center / contain no-repeat`;
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        flexShrink: 0,
        width: size,
        height: size,
        backgroundColor: 'currentColor',
        mask,
        WebkitMask: mask,
      }}
    />
  );
}
