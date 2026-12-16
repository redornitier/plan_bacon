import { useState } from 'react';
import { photoUrl } from '../shared/domain';
import { Icon } from './Icon';

export function FoodPhoto({ photo, name, eager = false }: { photo: string | null; name: string; eager?: boolean }) {
  const [unavailable, setUnavailable] = useState('');
  return photo && unavailable !== photo
    ? <img src={photoUrl(photo, true)} alt={'Ración de ' + name} width={400} height={400}
        loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setUnavailable(photo)}/>
    : <span className="catalog-placeholder"><Icon name="meal" size={28}/>{photo ? 'Foto no disponible' : 'Foto pendiente'}</span>;
}
