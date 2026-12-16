import type { Restaurant, Dish } from '../shared/domain';
import { PageHeading } from './PageHeading';
import { Icon } from './Icon';
import { useLoad } from './useLoad';
import { FoodPhoto } from './FoodPhoto';
import { restaurantPath, useServiceDay } from './catalogDisplay';
import { ErrorBox } from './Feedback';

export function RestaurantDirectory({ restaurants, back }: { restaurants: Restaurant[]; back: string }) {
  const today = useServiceDay();
  const catalog = useLoad<{ platos: Dish[] }>('/api/catalogo', today);
  const places = restaurants.map(restaurant => {
    const dishes = catalog.data?.platos.filter(d => d.restaurante_id === restaurant.id) ?? [];
    const serving = dishes.filter(d => d.menu_fecha === today).length;
    return { restaurant, serving, count: dishes.length, dish: dishes.find(d => d.foto_clave) };
  });
  // The API already orders restaurants alphabetically. Keep that order within each group.
  places.sort((a, b) => Number(!!b.serving) - Number(!!a.serving));
  return <section className="restaurant-directory">
    <a className="back-link" href={'#' + back}><Icon name="back"/>Volver a los platos</a>
    <PageHeading>Restaurantes</PageHeading>
    {catalog.loading ? <p className="loading" role="status">Buscando platos de cada restaurante…</p>
      : catalog.error ? <ErrorBox message={catalog.error} retry={catalog.retry}/>
      : !places.length ? <p className="intro">No hay restaurantes activos.</p>
      : <ul>{places.map(({ restaurant, dish, count, serving }) => {
          const href = '#' + restaurantPath(restaurant.id);
          return <li key={restaurant.id}>
            <a className="restaurant-summary" href={href}>
              <span className="restaurant-image">{dish ? <FoodPhoto photo={dish.foto_clave} name={dish.nombre}/> : <Icon name="restaurant" size={30}/>}</span>
              <div><h2>{restaurant.nombre}</h2><p>{count === 1 ? '1 plato' : count + ' platos'}</p></div>
              <Icon name="arrow"/>
            </a>
            <a className="text-button" data-available={serving > 0} href={href + (serving ? '?menu=hoy' : '/menu')}>
              {serving ? <><Icon name="calendar"/>Menú de hoy ({serving})</> : <><Icon name="plus"/>Añadir menú de hoy</>}
              <span className="sr-only"> en {restaurant.nombre}</span>
            </a>
          </li>;
        })}</ul>}
  </section>;
}
