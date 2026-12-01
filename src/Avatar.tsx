import { useState } from 'react';
import type { Profile } from '../shared/domain';

export function Avatar({ person, describePhoto = false }: { person: Pick<Profile, 'nombre_visible' | 'avatar_url'>; describePhoto?: boolean }) {
  const [failedUrl, setFailedUrl] = useState('');
  const url = person.avatar_url;
  return <span className="avatar" aria-hidden={describePhoto && url && url !== failedUrl ? undefined : true}>
    {url && url !== failedUrl
      ? <img src={url} alt={describePhoto ? `Foto de perfil de ${person.nombre_visible}` : ''} onError={() => setFailedUrl(url)}/>
      : Array.from(person.nombre_visible)[0]}
  </span>;
}
