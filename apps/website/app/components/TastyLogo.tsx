import { tasty } from '@tastyle/react';

const Mark = tasty({
  as: 'svg',
  element: 'LogoMark',
  styles: {
    display: 'block',
    flexShrink: 0,
    svgFill: '#ink',
    Frosting: { svgFill: '#paint' },
  },
});

export default function TastyLogo() {
  return (
    <Mark viewBox="0 0 80 80" aria-hidden="true">
      <g data-element="Frosting">
        <path d="M37 1C49 4 54 15 42 20C34 23.3 24 23 17 28C14 14 39 13 37 1Z" />
        <path d="M54 12C66 18 65 29 54 32.5C41 37 20 34.8 9 44C3 23 54 32 54 12Z" />
        <path d="M65.5 26C75 30 77 39 70 44H20C32 37.5 60 41 65.5 26Z" />
      </g>
      <path
        fillRule="evenodd"
        d="M6 48H74L65 70Q63 76 56 76H24Q17 76 15 70ZM26 53V59H36V71H44V59H54V53Z"
      />
    </Mark>
  );
}
