function formatTime(seconds) {
  const hrs = Math.floor(seconds / 3600)
    .toString()
    .padStart(2, "0");
  const mins = Math.floor((seconds % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const secs = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${hrs}:${mins}:${secs}`;
}

export default function TimerRing({ elapsed, progress }) {
  const size = 150;
  const radius = 68;
  const strokeWidth = 8;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.min(progress, 100) / 100);
  const center = size / 2;

  const bgStroke = "var(--border-color)";
  const gradientStart = "#60a5fa"; // Lighter, more vibrant blue
  const gradientEnd = "#3b82f6"; // Standard primary blue

  return (
    <div className="timer-ring-wrapper">
      <svg width={size} height={size} className="timer-ring-svg">
        <defs>
          <linearGradient
            id="timerGradient"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%"
          >
            <stop offset="0%" stopColor={gradientStart} />
            <stop offset="100%" stopColor={gradientEnd} />
          </linearGradient>
        </defs>
        {/* Background circle */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={bgStroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        {/* Progress circle */}
        <circle
          style={{ filter: 'drop-shadow(0 0 12px var(--shadow-glow))' }}
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="url(#timerGradient)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${center} ${center})`}
          className="timer-ring-progress-circle"
        />
      </svg>

      <div className="timer-ring-content">
        <div className="timer-ring-time">{formatTime(elapsed)}</div>
        <div className="timer-ring-label">Today</div>
      </div>
    </div>
  );
}
