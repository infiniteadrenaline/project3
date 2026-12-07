import { randomBytes } from 'node:crypto';
import { config } from 'dotenv';
import bcrypt from 'bcryptjs';
import { Client } from 'pg';

config({ path: '.env.local' });
config({ path: '.env' });

const slug = process.env.RESTAURANT_SLUG ?? 'osteria-lumina';
const managerEmail = (process.env.SEED_MANAGER_EMAIL ?? 'manager@osterialumina.com').toLowerCase();
// Password for the seeded demo accounts. Override the manager's with
// SEED_MANAGER_PASSWORD; the waiter/kitchen accounts always use this value so
// the credentials printed at the end of the seed match the README.
const demoPassword = 'Lumina!2026';
const managerPassword = process.env.SEED_MANAGER_PASSWORD ?? demoPassword;
const managerPasswordFromEnv = Boolean(process.env.SEED_MANAGER_PASSWORD);

const img = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=80`;
const qrToken = () => randomBytes(9).toString('base64url');

type SeedOption = { name: string; delta?: number };
type SeedGroup = { name: string; min: number; max: number; options: SeedOption[] };
type SeedItem = {
  name: string;
  description: string;
  price: number;
  image?: string;
  tags?: string[];
  featured?: boolean;
  unavailable?: boolean;
  groups?: SeedGroup[];
  /** Long-form copy for the dish page; falls back to `description`. */
  story?: string;
  ingredients?: string;
  allergens?: string;
  dietary?: string;
};
type SeedCategory = { name: string; description: string; items: SeedItem[] };

const MENU: SeedCategory[] = [
  {
    name: 'Antipasti',
    description: 'Small plates to open the table.',
    items: [
      {
        name: 'Burrata & Peach',
        description: 'Creamy Puglian burrata, grilled peaches, basil oil, aged balsamic, toasted sourdough.',
        story:
          'Our most-ordered antipasto. The burrata is flown in twice a week from a small caseificio outside Bari and torn to order, so the centre is still warm and loose when it reaches the table. Grilled white peaches and a few drops of twelve-year balsamic do the rest.',
        ingredients: 'Puglian burrata, white peach, basil oil, aged balsamic, sourdough, sea salt',
        allergens: 'Milk, gluten',
        dietary: 'Vegetarian. Can be served without sourdough for a gluten-free version.',
        price: 1600,
        image: img('photo-1546069901-ba9599a7e63c'),
        tags: ['vegetarian'],
        featured: true,
      },
      {
        name: 'Focaccia della Casa',
        description: 'Rosemary focaccia baked each morning, Ligurian olive oil, flaked sea salt.',
        story:
          'Made from the same slow-fermented dough as our pizza, left to prove overnight and baked in the wood oven before service. It is the thing regulars ask for before they have sat down.',
        ingredients: 'Stoneground flour, rosemary, Ligurian olive oil, sea salt, yeast',
        allergens: 'Gluten',
        dietary: 'Vegan.',
        price: 800,
        image: img('photo-1572449043416-55f4685c9bb7'),
        tags: ['vegan'],
        groups: [
          {
            name: 'Add a dip',
            min: 0,
            max: 2,
            options: [
              { name: 'Whipped ricotta & honey', delta: 400 },
              { name: 'Green olive tapenade', delta: 350 },
              { name: 'Calabrian chili butter', delta: 350 },
            ],
          },
        ],
      },
      {
        name: 'Polpette al Sugo',
        description: 'Beef and pork meatballs braised in San Marzano tomato, pecorino, grilled bread.',
        price: 1400,
        image: img('photo-1521305916504-4a1121188589'),
      },
      {
        name: 'Carciofi Fritti',
        description: 'Crisp fried artichokes, lemon aioli, wild fennel pollen.',
        price: 1300,
        image: img('photo-1498837167922-ddd27525d352'),
        tags: ['vegetarian'],
      },
      {
        name: 'Crudo di Branzino',
        description: 'Sea bass crudo, blood orange, Castelvetrano olive, chili, mint.',
        price: 1800,
        image: img('photo-1512621776951-a57141f2eefd'),
        tags: ['gluten-free'],
      },
    ],
  },
  {
    name: 'Pasta',
    description: 'Rolled and cut by hand every afternoon.',
    items: [
      {
        name: 'Cacio e Pepe',
        description: 'Tonnarelli, Pecorino Romano DOP, cracked Tellicherry pepper. Three ingredients, no shortcuts.',
        price: 2100,
        image: img('photo-1551183053-bf91a1d81141'),
        tags: ['vegetarian'],
        featured: true,
      },
      {
        name: 'Rigatoni all’Amatriciana',
        description: 'Guanciale, San Marzano tomato, Pecorino, dried chili.',
        price: 2300,
        image: img('photo-1473093295043-cdd812d0e601'),
        featured: true,
      },
      {
        name: 'Tagliatelle al Ragù',
        description: 'Six-hour beef and pork ragù, Parmigiano Reggiano 24 months, fresh egg tagliatelle.',
        price: 2500,
        image: img('photo-1551183053-bf91a1d81141'),
        featured: true,
      },
      {
        name: 'Gnocchi di Patate',
        description: 'Pillowy potato gnocchi, brown butter, sage, toasted hazelnut.',
        price: 2200,
        image: img('photo-1473093226795-af9932fe5856'),
        tags: ['vegetarian'],
      },
      {
        name: 'Linguine alle Vongole',
        description: 'Manila clams, white wine, garlic, parsley, a touch of chili.',
        price: 2700,
        image: img('photo-1563379926898-05f4575a45d8'),
      },
      {
        name: 'Pasta del Giorno',
        description: 'Ask your server — whatever the kitchen is most proud of today.',
        price: 2400,
        image: img('photo-1473093295043-cdd812d0e601'),
        unavailable: true,
      },
    ],
  },
  {
    name: 'Secondi',
    description: 'Mains from the wood-fired grill.',
    items: [
      {
        name: 'Branzino al Forno',
        description: 'Whole roasted sea bass, salsa verde, charred lemon, rosemary potatoes.',
        price: 3400,
        image: img('photo-1512621776951-a57141f2eefd'),
        tags: ['gluten-free'],
        featured: true,
        groups: [
          {
            name: 'Preparation',
            min: 1,
            max: 1,
            options: [{ name: 'Whole fish (served on the bone)' }, { name: 'Filleted in the kitchen' }],
          },
        ],
      },
      {
        name: 'Bistecca alla Fiorentina',
        description: 'Dry-aged 28oz porterhouse for two, rosemary, sea salt, grilled radicchio.',
        price: 8900,
        image: img('photo-1544025162-d76694265947'),
        groups: [
          {
            name: 'Doneness',
            min: 1,
            max: 1,
            options: [{ name: 'Rare' }, { name: 'Medium-rare' }, { name: 'Medium' }],
          },
          {
            name: 'Additions',
            min: 0,
            max: 2,
            options: [
              { name: 'Salsa verde', delta: 200 },
              { name: 'Gorgonzola dolce butter', delta: 400 },
            ],
          },
        ],
      },
      {
        name: 'Pollo al Mattone',
        description: 'Brick-pressed half chicken, lemon, garlic, rosemary, bitter greens.',
        price: 2800,
        image: img('photo-1594007654729-407eedc4be65'),
        tags: ['gluten-free'],
      },
      {
        name: 'Melanzane Parmigiana',
        description: 'Slow-baked aubergine, tomato, basil, mozzarella di bufala, Parmigiano.',
        price: 2400,
        image: img('photo-1504674900247-0877df9cc836'),
        tags: ['vegetarian'],
      },
    ],
  },
  {
    name: 'Pizza',
    description: '72-hour cold-fermented dough, baked at 480°C.',
    items: [
      {
        name: 'Margherita',
        description: 'San Marzano tomato, fior di latte, basil, Nocellara olive oil.',
        price: 1700,
        image: img('photo-1565299624946-b28f40a0ae38'),
        tags: ['vegetarian'],
        groups: [
          {
            name: 'Crust',
            min: 1,
            max: 1,
            options: [{ name: 'Classic' }, { name: 'Extra crispy', delta: 100 }],
          },
          {
            name: 'Extra toppings',
            min: 0,
            max: 4,
            options: [
              { name: 'Burrata', delta: 450 },
              { name: 'Prosciutto di Parma', delta: 500 },
              { name: 'Calabrian chili', delta: 150 },
              { name: 'Mushrooms', delta: 250 },
              { name: 'Green olives', delta: 200 },
            ],
          },
        ],
      },
      {
        name: 'Diavola',
        description: 'Spicy salame piccante, tomato, fior di latte, Calabrian chili honey.',
        price: 1900,
        image: img('photo-1568901346375-23c9450c58cd'),
      },
      {
        name: 'Quattro Formaggi',
        description: 'Fior di latte, gorgonzola, taleggio, Parmigiano, walnut, thyme.',
        price: 2000,
        image: img('photo-1559847844-5315695dadae'),
        tags: ['vegetarian'],
      },
      {
        name: 'Funghi e Salsiccia',
        description: 'Wild mushrooms, fennel sausage, mozzarella, garlic cream.',
        price: 2000,
        image: img('photo-1565299624946-b28f40a0ae38'),
      },
    ],
  },
  {
    name: 'Dolci',
    description: 'Made in house each morning.',
    items: [
      {
        name: 'Tiramisù',
        description: 'Savoiardi, mascarpone, espresso, Marsala, cocoa.',
        price: 1100,
        image: img('photo-1571877227200-a0d98ea607e9'),
        tags: ['vegetarian'],
        featured: true,
      },
      {
        name: 'Panna Cotta',
        description: 'Vanilla bean panna cotta, macerated berries.',
        price: 1000,
        image: img('photo-1488477181946-6428a0291777'),
        tags: ['vegetarian', 'gluten-free'],
      },
      {
        name: 'Affogato',
        description: 'Fior di latte gelato drowned in a shot of our espresso.',
        price: 900,
        image: img('photo-1497034825429-c343d7c6a68f'),
        tags: ['vegetarian'],
        groups: [
          {
            name: 'Add a liqueur',
            min: 0,
            max: 1,
            options: [
              { name: 'Frangelico', delta: 500 },
              { name: 'Amaretto', delta: 500 },
            ],
          },
        ],
      },
    ],
  },
  {
    name: 'Bevande',
    description: 'Wine, beer and soft drinks.',
    items: [
      {
        name: 'House Red — Chianti Classico',
        description: 'Sangiovese, Tuscan hills. Glass 150ml.',
        price: 1000,
        image: img('photo-1510812431401-41d2bd2722f3'),
        tags: ['vegan'],
      },
      {
        name: 'House White — Vermentino',
        description: 'Bright, saline, from the Ligurian coast. Glass 150ml.',
        price: 1000,
        image: img('photo-1474722883778-792e7990302f'),
        tags: ['vegan'],
      },
      {
        name: 'Aperol Spritz',
        description: 'Aperol, prosecco, soda, orange.',
        price: 1200,
        image: img('photo-1544145945-f90425340c7e'),
      },
      {
        name: 'Sparkling Water',
        description: '750ml bottle, Ferrarelle.',
        price: 400,
        image: img('photo-1521305916504-4a1121188589'),
        tags: ['vegan'],
      },
      {
        name: 'Espresso',
        description: 'Single shot, single origin, roasted in town.',
        price: 350,
        image: img('photo-1510707577719-ae7c14805e3a'),
        tags: ['vegan'],
      },
    ],
  },
];

const HOURS: [number, string | null, string | null, boolean, string | null][] = [
  [1, null, null, true, 'Closed Mondays'],
  [2, '17:00', '22:00', false, null],
  [3, '17:00', '22:00', false, null],
  [4, '17:00', '22:00', false, null],
  [5, '16:30', '23:00', false, null],
  [6, '16:30', '23:00', false, null],
  [0, '16:30', '21:30', false, 'Sunday suppers'],
];

const TABLES: [string, string, number][] = [
  ['1', 'Dining room', 2],
  ['2', 'Dining room', 2],
  ['3', 'Dining room', 4],
  ['4', 'Dining room', 4],
  ['5', 'Dining room', 6],
  ['6', 'Window', 2],
  ['7', 'Window', 2],
  ['8', 'Bar', 1],
  ['9', 'Bar', 1],
  ['10', 'Patio', 4],
  ['11', 'Patio', 4],
  ['12', 'Terrace', 8],
];

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'require' ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();

  try {
    await client.query('begin');

    const existing = await client.query<{ id: string }>('select id from restaurants where slug = $1', [slug]);
    const force = process.argv.includes('--force');
    if (existing.rows[0] && !force) {
      console.log(`Restaurant "${slug}" already exists — seed skipped. Use --force to rebuild.`);
      await client.query('rollback');
      return;
    }
    // Deleting the restaurant cascades to its menu, staff, orders and messages,
    // which is the point of --force: a clean demo dataset.
    if (existing.rows[0]) {
      await client.query('delete from restaurants where id = $1', [existing.rows[0].id]);
      console.log(`Rebuilding "${slug}" from scratch.`);
    }

    const restaurant = await client.query<{ id: string }>(
      `insert into restaurants (slug, name, tagline, description, cuisine, price_range, phone, email,
                                address_line1, city, postal_code, maps_url, hero_image_url, logo_text,
                                accent_color, reservation_slot_minutes, max_party_size, min_lead_minutes,
                                max_advance_days, timezone, accepts_orders, order_lead_minutes, is_demo)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,30,12,15,60,'America/Los_Angeles',true,20,true)
       returning id`,
      [
        slug,
        'Osteria Lumina',
        'Handmade pasta, wood fire, and a table waiting for you.',
        'A neighbourhood osteria on SE Division. We roll our pasta every afternoon, bake focaccia each morning, and cook over a wood fire built from Oregon oak. Twelve tables, a small bar, and a patio that catches the evening light.',
        'Italian',
        '$$',
        '(503) 555-0134',
        'ciao@osterialumina.com',
        '3342 SE Division St',
        'Portland',
        '97202',
        'https://maps.google.com/?q=3342+SE+Division+St+Portland+OR',
        img('photo-1414235077428-338989a2e8c0'),
        'Osteria Lumina',
        '#c2410c',
      ],
    );
    const restaurantId = restaurant.rows[0].id;

    for (const [weekday, opens, closes, closed, note] of HOURS) {
      await client.query(
        `insert into opening_hours (restaurant_id, weekday, opens_at, closes_at, is_closed, note)
         values ($1,$2,$3,$4,$5,$6)`,
        [restaurantId, weekday, opens, closes, closed, note],
      );
    }

    for (const [label, zone, seats] of TABLES) {
      await client.query(
        `insert into tables (restaurant_id, label, zone, seats, qr_token) values ($1,$2,$3,$4,$5)`,
        [restaurantId, label, zone, seats, qrToken()],
      );
    }

    const managerHash = await bcrypt.hash(managerPassword, 11);
    await client.query(
      `insert into staff_users (restaurant_id, email, name, password_hash, role, status)
       values ($1,$2,$3,$4,'manager','active')`,
      [restaurantId, managerEmail, 'Giulia Ferraro', managerHash],
    );

    const demoHash = await bcrypt.hash(demoPassword, 11);
    const staff: [string, string, string][] = [
      ['waiter@osterialumina.com', 'Marco Bellini', 'waiter'],
      ['kitchen@osterialumina.com', 'Sam Okafor', 'kitchen'],
    ];
    for (const [email, name, role] of staff) {
      await client.query(
        `insert into staff_users (restaurant_id, email, name, password_hash, role, status)
         values ($1,$2,$3,$4,$5,'active')`,
        [restaurantId, email, name, demoHash, role],
      );
    }

    let categoryOrder = 0;
    for (const category of MENU) {
      const cat = await client.query<{ id: string }>(
        `insert into menu_categories (restaurant_id, name, description, sort_order) values ($1,$2,$3,$4) returning id`,
        [restaurantId, category.name, category.description, categoryOrder++],
      );
      const categoryId = cat.rows[0].id;

      let itemOrder = 0;
      for (const item of category.items) {
        const inserted = await client.query<{ id: string }>(
          `insert into menu_items (restaurant_id, category_id, name, description, long_description,
                                   ingredients, allergens, dietary_info, price_cents, image_url,
                                   is_available, is_featured, dietary_tags, sort_order)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
          [
            restaurantId,
            categoryId,
            item.name,
            item.description,
            item.story ?? null,
            item.ingredients ?? null,
            item.allergens ?? null,
            item.dietary ?? null,
            item.price,
            item.image ?? null,
            !item.unavailable,
            Boolean(item.featured),
            item.tags ?? [],
            itemOrder++,
          ],
        );
        const itemId = inserted.rows[0].id;

        let groupOrder = 0;
        for (const group of item.groups ?? []) {
          const g = await client.query<{ id: string }>(
            `insert into menu_option_groups (restaurant_id, menu_item_id, name, min_select, max_select, sort_order)
             values ($1,$2,$3,$4,$5,$6) returning id`,
            [restaurantId, itemId, group.name, group.min, group.max, groupOrder++],
          );
          let optionOrder = 0;
          for (const option of group.options) {
            await client.query(
              `insert into menu_options (restaurant_id, group_id, name, price_delta_cents, sort_order)
               values ($1,$2,$3,$4,$5)`,
              [restaurantId, g.rows[0].id, option.name, option.delta ?? 0, optionOrder++],
            );
          }
        }
      }
    }

    await client.query('commit');
    console.log('Seeded Osteria Lumina.');
    console.log(
      managerPasswordFromEnv
        ? `  Manager: ${managerEmail} (password from SEED_MANAGER_PASSWORD)`
        : `  Manager: ${managerEmail} (password ${demoPassword})`,
    );
    console.log(
      managerPasswordFromEnv
        ? `  Demo staff: waiter@osterialumina.com / kitchen@osterialumina.com (${demoPassword})`
        : '  Demo staff: waiter@osterialumina.com / kitchen@osterialumina.com (same password)',
    );
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
