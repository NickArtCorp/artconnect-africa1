import React from 'react';
import logoImg from '../assets/logo.png';

export function Logo({ className = "h-14 w-auto" }) {
  return (
    <img
      src={logoImg}
      alt="ArtConnect Africa"
      className={`object-contain bg-transparent ${className}`}
    />
  );
}
