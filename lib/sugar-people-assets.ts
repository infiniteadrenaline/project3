/**
 * Sugar People reference media. The files are served from the public reference
 * repository so every supplied image and the promotional video has a stable,
 * explicit mapping. Storefront settings always take precedence over defaults.
 */
const base = 'https://raw.githubusercontent.com/Explora222/Sugar-People/main/';
const files = {
  "hero": "hero.webp",
  "story": "7 colors.webp",
  "about": "about.webp",
  "ambience": "ambience.webp",
  "burger": "burger.WEBP",
  "cocktailOne": "cock 1.webp",
  "cocktailTwo": "cock 2.webp",
  "cocktail": "cocktail.webp",
  "chocolate": "dark chocolate.jpg",
  "fish": "fish.WEBP",
  "henny": "henny.webp",
  "interiorOne": "int.webp",
  "interiorTwo": "int 2.webp",
  "oxtail": "oxtail.jpg",
  "pan": "pan.jpg",
  "platterWebp": "platter.WEBP",
  "platter": "platter.jpg",
  "prawn": "prawn.jpg",
  "rooibos": "rooibos.jpg",
  "salad": "salad.jpg",
  "soweto": "soweto.jpg",
  "sundae": "sundae.jpg",
  "wine": "wine.jpg",
  "wors": "wors.jpg",
  "melktert": "Melktert.jpg",
  "video": "sugar.mp4"
} as const;
export const sugarPeopleAssets = Object.fromEntries(
  Object.entries(files).map(([key, file]) => [key, base + encodeURIComponent(file).replace(/%2F/g, '/')]),
) as Record<keyof typeof files, string>;
export const sugarPeopleGallery = [
  sugarPeopleAssets.about, sugarPeopleAssets.ambience, sugarPeopleAssets.interiorOne,
  sugarPeopleAssets.interiorTwo, sugarPeopleAssets.henny, sugarPeopleAssets.burger,
  sugarPeopleAssets.platterWebp, sugarPeopleAssets.platter, sugarPeopleAssets.wors,
  sugarPeopleAssets.oxtail, sugarPeopleAssets.pan, sugarPeopleAssets.fish,
  sugarPeopleAssets.prawn, sugarPeopleAssets.salad, sugarPeopleAssets.cocktail,
  sugarPeopleAssets.cocktailOne, sugarPeopleAssets.cocktailTwo, sugarPeopleAssets.melktert,
  sugarPeopleAssets.chocolate, sugarPeopleAssets.sundae, sugarPeopleAssets.rooibos,
  sugarPeopleAssets.wine, sugarPeopleAssets.soweto,
] as const;
