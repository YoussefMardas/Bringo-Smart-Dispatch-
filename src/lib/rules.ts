/** Règle de gestion : un picker ne peut pas avoir plus de 3 commandes simultanément. */
export const MAX_ORDERS_PER_PICKER = 3;

/** Temps moyen de préparation d'un article (minutes) : sert aux estimations de durée. */
export const MINUTES_PER_ARTICLE = 2;
/** Durée maximale de préparation par picker et par créneau (minutes). */
export const MAX_PREP_MINUTES = 120;
/** Plafond d'articles par picker soit 2 h à 2 min/article (respecté dans la mesure du possible). */
export const MAX_ARTICLES_PER_PICKER = MAX_PREP_MINUTES / MINUTES_PER_ARTICLE;
