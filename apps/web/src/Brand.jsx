import React from 'react';

export function BrandMark() {
  return <span className="connect-mark" aria-hidden="true"><i /><i /></span>;
}

export default function Brand({ href = '/?studio=1' }) {
  return <a className="connect-brand" href={href}>
    <BrandMark />
    <span>ISL Connect</span>
  </a>;
}
