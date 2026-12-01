const images = {
  ring: 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=1000&q=80',
  hoops: 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=1000&q=80',
  chain: 'https://images.unsplash.com/photo-1635767798638-3e25273a8236?auto=format&fit=crop&w=1000&q=80',
  pendant: 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=1000&q=80',
  bracelet: 'https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=1000&q=80',
};

export const products = [
  { id: 'sculpted-dome-ring', name: 'The Sculpted Dome Ring', category: 'Rings', type: 'Ring', material: 'Sterling Silver', style: 'Minimal', price: 3999, originalPrice: 4999, rating: 4.9, reviews: 86, availability: 'In stock', tag: 'Bestseller', image: images.ring, images: [images.ring], sizes: ['5', '6', '7', '8', '9'], weight: '5.2g', description: 'A bold, polished dome with a softened profile. The everyday statement piece, made to sit beautifully on its own or stacked.', delivery: 'Arrives by 18–21 Nov', care: 'Polish gently with a soft cloth and store in the supplied pouch.' },
  { id: 'orbit-huggie-hoops', name: 'Orbit Huggie Hoops', category: 'Earrings', type: 'Earrings', material: 'Sterling Silver', style: 'Everyday', price: 2999, originalPrice: 3499, rating: 4.8, reviews: 54, availability: 'In stock', tag: 'New', image: images.hoops, images: [images.hoops], sizes: ['One size'], weight: '3.8g', description: 'Small hoops with a smooth, weightless curve. Designed for all-day wear and effortless layering.', delivery: 'Arrives by 18–21 Nov', care: 'Keep away from perfume and moisture when not wearing.' },
  { id: 'luna-signet-pendant', name: 'Luna Signet Pendant', category: 'Pendants', type: 'Pendant', material: 'Sterling Silver', style: 'Sculptural', price: 4499, originalPrice: 5499, rating: 4.9, reviews: 62, availability: 'Low stock', tag: 'Limited', image: images.pendant, images: [images.pendant], sizes: ['18 in'], weight: '7.4g', description: 'A crescent-shaped pendant inspired by the quiet pull of the moon. A sculptural finish for everyday rituals.', delivery: 'Arrives by 18–21 Nov', care: 'Avoid direct contact with lotions, creams, and household chemicals.' },
  { id: 'organic-cuff', name: 'Organic Cuff', category: 'Bracelets', type: 'Bracelet', material: 'Sterling Silver', style: 'Sculptural', price: 7999, originalPrice: null, rating: 4.8, reviews: 28, availability: 'In stock', tag: '', image: images.bracelet, images: [images.bracelet], sizes: ['S/M', 'M/L'], weight: '12.3g', description: 'An open cuff with a naturally imperfect edge, finished by hand for a softly tactile surface.', delivery: 'Arrives by 18–21 Nov', care: 'Wipe clean after wearing and keep away from hard surfaces.' },
];

export const categories = ['Rings', 'Earrings', 'Necklaces', 'Bracelets', 'Pendants', 'Anklets'];
export const getProduct = (id) => products.find((product) => product.id === id);
