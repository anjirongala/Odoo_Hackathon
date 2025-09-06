import React, { useEffect, useMemo, useState, useRef } from "react";

// --- Simple icons ---
const Plus = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}><path strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14"/></svg>
);
const Trash = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}><path strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M8 6v14m8-14v14M5 6l1 14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-14M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>
);
const Pencil = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}><path strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>
);
const CartIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}><path strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H6.4M7 13L5.4 5M7 13l-2 9m12-9l2 9M9 22a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"/></svg>
);
const Back = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}><path strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M15 18l-6-6 6-6"/></svg>
);

// --- Utilities & Local Storage Helpers ---
const LS_KEYS = {
  users: "ecofinds_users",
  listings: "ecofinds_listings",
  session: "ecofinds_session",
  purchases: "ecofinds_purchases",
  cart: "ecofinds_cart",
  offers: "ecofinds_offers",
};

const CATEGORIES = [
  "Clothing",
  "Electronics",
  "Furniture",
  "Books",
  "Home & Kitchen",
  "Sports",
  "Toys",
  "Other",
];

const placeholderImg =
  "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?q=80&w=1200&auto=format&fit=crop";

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

const readLS = (k, fallback) => {
  try {
    const v = localStorage.getItem(k);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
};
const writeLS = (k, v) => localStorage.setItem(k, JSON.stringify(v));

// -----------------------
// --- AI Helpers (Mock + Hooks for real APIs)
// -----------------------

// NOTE: All 'AI' functions here are prototypes/mock implementations suitable for the hackathon.
// For production, replace these with backend endpoints that call actual AI services (OpenAI, HuggingFace, Vision APIs, embeddings + vector DB, etc.)

function aiSuggestPrice(listing, allListings) {
  const same = allListings.filter(l => l.category === listing.category && l.price).map(l => Number(l.price));
  const median = same.length ? same.sort((a,b)=>a-b)[Math.floor(same.length/2)] : null;
  const base = median || (Number(listing.price) || 1000);
  const title = (listing.title || "").toLowerCase();
  const desc = (listing.description || "").toLowerCase();
  let factor = 1;
  if (title.includes("vintage") || desc.includes("vintage")) factor += 0.2;
  if (desc.includes("like new") || desc.includes("mint")) factor += 0.15;
  if ((desc.includes("worn") || desc.includes("used")) && desc.includes("heavy")) factor -= 0.2;
  const suggested = Math.max(50, Math.round(base * factor / 10) * 10);
  return suggested;
}

function aiAutoFillDescription(title, category) {
  return `${title} — a great ${category.toLowerCase()} item. Gently used and well cared for. Perfect for buyers who want a sustainable and affordable choice. Contact seller for more details.`;
}

function aiScoreSimilarity(aText, bText) {
  const split = s => (s||"").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).filter(w=>w.length>2);
  const a = new Set(split(aText));
  const b = new Set(split(bText));
  let shared = 0;
  a.forEach(w=>{ if (b.has(w)) shared++; });
  return shared;
}

function aiRecommend(listing, allListings, me) {
  if (!listing) return [];
  const candidates = allListings.filter(l => l.id !== listing.id);
  const scored = candidates.map(c => {
    let score = 0;
    if (c.category === listing.category) score += 5;
    score += aiScoreSimilarity(listing.title + " " + listing.description, c.title + " " + c.description);
    if (c.ownerId && c.ownerId !== listing.ownerId) score += 0.5;
    return { c, score };
  }).sort((x,y)=>y.score - x.score);
  return scored.slice(0,6).map(s=>s.c);
}

function aiSmartSearch(query, allListings) {
  const q = (query||"").toLowerCase();
  if (!q) return allListings;
  const tokens = q.split(/[^a-z0-9]+/).filter(Boolean).filter(t=>t.length>1);
  return allListings.map(l => {
    let score = 0;
    const text = ((l.title||"") + " " + (l.description||"") + " " + (l.category||"")).toLowerCase();
    tokens.forEach(t => {
      if (text.includes(t)) score += (text.indexOf(t) === 0 ? 3 : 1);
    });
    score += aiScoreSimilarity(l.title, query) * 0.5;
    return { l, score };
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).map(x=>x.l);
}

// Mock visual analyzer: returns tags + suggested category/title
function aiAnalyzeImageMock(imageUrl) {
  // very lightweight heuristics based on URL keywords (demo only)
  const t = (imageUrl||"").toLowerCase();
  const tags = [];
  if (t.includes("denim") || t.includes("jacket")) tags.push("denim", "jacket", "clothing");
  if (t.includes("kindle") || t.includes("book")) tags.push("electronics", "ebook");
  if (t.includes("chair") || t.includes("wood")) tags.push("furniture", "wood");
  if (tags.length===0) tags.push("pre-loved", "used");
  const suggestedCategory = tags.includes("clothing") ? "Clothing" : tags.includes("furniture") ? "Furniture" : tags.includes("electronics") ? "Electronics" : "Other";
  const suggestedTitle = `${tags[0] || 'Item'} — pre-loved ${suggestedCategory.toLowerCase()}`;
  const suggestedDescription = `Detected tags: ${tags.join(", ")}. This appears to be a ${suggestedCategory.toLowerCase()} item. Provide condition details for best results.`;
  const suggestedPrice =  Math.max(99, Math.round((Math.random()*2000 + 200)/10)*10);
  return { tags, suggestedCategory, suggestedTitle, suggestedDescription, suggestedPrice };
}

// Simple fraud heuristics
function fraudScore(listing, allListings) {
  let score = 0;
  const title = (listing.title||"").toLowerCase();
  if (title.length < 3) score += 2;
  const duplicates = allListings.filter(l => l.title && l.title.toLowerCase() === listing.title.toLowerCase());
  if (duplicates.length > 1) score += 2;
  if (Number(listing.price) < 10) score += 3; // suspiciously low
  return score; // higher => more suspicious
}

// Simple sustainability calculator (prototype)
function sustainabilityImpact(listing) {
  // return estimated CO2 saved (kg) by buying second-hand vs new — toy formula
  // categories have different baseline manufacturing emissions
  const baseline = {
    Clothing: 30,
    Electronics: 200,
    Furniture: 150,
    Books: 5,
    "Home & Kitchen": 60,
    Sports: 40,
    Toys: 10,
    Other: 25
  };
  const base = baseline[listing.category] || 25;
  // older/heavier items assumed to save more
  const multiplier = (listing.description && listing.description.toLowerCase().includes("gently")) ? 0.9 : 1.0;
  const saved = Math.round(base * multiplier);
  return saved; // kg CO2 saved (estimate)
}

// -----------------------
// --- Data Layer (mock)
// -----------------------
function useEcoStore() {
  const [users, setUsers] = useState(() => readLS(LS_KEYS.users, []));
  const [listings, setListings] = useState(() => readLS(LS_KEYS.listings, []));
  const [session, setSession] = useState(() => readLS(LS_KEYS.session, null));
  const [purchases, setPurchases] = useState(() => readLS(LS_KEYS.purchases, []));
  const [cart, setCart] = useState(() => readLS(LS_KEYS.cart, []));
  const [offers, setOffers] = useState(() => readLS(LS_KEYS.offers, []));

  useEffect(() => writeLS(LS_KEYS.users, users), [users]);
  useEffect(() => writeLS(LS_KEYS.listings, listings), [listings]);
  useEffect(() => writeLS(LS_KEYS.session, session), [session]);
  useEffect(() => writeLS(LS_KEYS.purchases, purchases), [purchases]);
  useEffect(() => writeLS(LS_KEYS.cart, cart), [cart]);
  useEffect(() => writeLS(LS_KEYS.offers, offers), [offers]);

  const me = useMemo(() => users.find(u => u.id === session?.userId) || null, [users, session]);

  // Auth
  const signup = ({ email, password, username }) => {
    if (users.some(u => u.email === email)) throw new Error("Email already registered.");
    const user = { id: uid(), email, password, username: username || email.split("@")[0], avatar: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(username || email)}` };
    setUsers([...users, user]);
    setSession({ userId: user.id });
  };
  const login = ({ email, password }) => {
    const u = users.find(u => u.email === email && u.password === password);
    if (!u) throw new Error("Invalid email or password");
    setSession({ userId: u.id });
  };
  const logout = () => setSession(null);
  const updateProfile = (patch) => {
    if (!me) return;
    setUsers(users.map(u => (u.id === me.id ? { ...u, ...patch } : u)));
  };

  // Listings CRUD
  const addListing = (l) => {
    const listing = { id: uid(), ownerId: me.id, createdAt: Date.now(), image: placeholderImg, ...l };
    setListings([listing, ...listings]);
    return listing.id;
  };
  const updateListing = (id, patch) => setListings(listings.map(l => (l.id === id ? { ...l, ...patch } : l)));
  const deleteListing = (id) => setListings(listings.filter(l => l.id !== id));

  // Cart & Purchases
  const addToCart = (listingId) => {
    if (!cart.find(c => c.userId === me.id && c.listingId === listingId)) {
      setCart([{ id: uid(), userId: me.id, listingId }, ...cart]);
    }
  };
  const removeFromCart = (cartId) => setCart(cart.filter(c => c.id !== cartId));
  const myCartItems = useMemo(() => cart.filter(c => c.userId === me?.id), [cart, me]);
  const checkout = () => {
    const items = myCartItems.map(c => ({ id: uid(), userId: me.id, listingId: c.listingId, purchasedAt: Date.now() }));
    setPurchases([...items, ...purchases]);
    setCart(cart.filter(c => c.userId !== me.id));
  };
  const myPurchases = useMemo(() => purchases.filter(p => p.userId === me?.id), [purchases, me]);

  // Offers (negotiation)
  const makeOffer = (listingId, buyerId, amount) => {
    const offer = { id: uid(), listingId, buyerId, amount, status: 'pending', createdAt: Date.now() };
    setOffers([offer, ...offers]);
    return offer;
  };
  const respondOffer = (offerId, response) => {
    setOffers(offers.map(o => o.id === offerId ? { ...o, status: response } : o));
  };
  const myOffers = useMemo(() => offers.filter(o => o.buyerId === me?.id), [offers, me]);
  const offersForMyListings = useMemo(() => offers.filter(o => listings.find(l=>l.id===o.listingId)?.ownerId === me?.id), [offers, listings, me]);

  return {
    users, listings, me,
    signup, login, logout, updateProfile,
    addListing, updateListing, deleteListing,
    addToCart, removeFromCart, myCartItems, checkout, myPurchases,
    makeOffer, respondOffer, myOffers, offersForMyListings,
  };
}

// --- UI Helpers ---
function VoiceSearch({ onResult }) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  useEffect(()=>{
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    const r = new SpeechRecognition();
    r.lang = 'en-US';
    r.interimResults = false;
    r.onresult = (e)=>{
      const t = e.results[0][0].transcript;
      onResult && onResult(t);
      setListening(false);
    };
    r.onend = ()=> setListening(false);
    recognitionRef.current = r;
  }, [onResult]);

  const toggle = ()=>{
    const r = recognitionRef.current;
    if (!r) return alert('Voice search not supported in this browser.');
    if (listening) { r.stop(); setListening(false); }
    else { r.start(); setListening(true); }
  };

  return (
    <button onClick={toggle} className={`px-3 py-1.5 rounded-xl border ${listening? 'bg-emerald-50':''}`}>{listening? 'Listening...' : '🎤'}</button>
  );
}

// --- AI Chatbot (replace assistant with a conversational bot) ---
function AIBot({ open, onClose, onSendToBackend }) {
  const [q, setQ] = useState("");
  const [log, setLog] = useState([]);
  useEffect(()=>{ if (!open) { setQ(""); setLog([]); } }, [open]);

  const addMessage = (from, text) => setLog(prev => [...prev, { id: uid(), from, text, ts: Date.now() }]);

  const ask = async () => {
    if (!q) return;
    const userQ = q;
    addMessage('user', userQ);
    setQ("");

    // Try backend if provided
    if (onSendToBackend) {
      try {
        const res = await onSendToBackend(userQ);
        addMessage('bot', res || 'No response from AI backend.');
        return;
      } catch (e) {
        addMessage('bot', `Error contacting AI backend: ${e.message}`);
        return;
      }
    }

    // Local fallback: rule-based + small heuristics
    const req = userQ.toLowerCase();
    let resp = "Sorry, I couldn't help with that. Try asking about pricing, listing tips, or search help.";
    if (req.includes("price")) resp = "Use the 'AI: Suggest Price' button on Add Listing. It compares similar items and provides a suggested price.";
    if (req.includes("autofill") || req.includes("description")) resp = "Try 'AI: Autofill Description' while creating a listing — it builds a short description from title + category.";
    if (req.includes("recommend")) resp = "Open any product and check 'Similar items you may like' for AI-based recommendations.";
    if (req.includes("sustain")) resp = "Buying second-hand reduces manufacturing emissions. On product pages we show an estimated CO2 saved metric.";
    addMessage('bot', resp);
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-4">
      <div className="bg-white w-full md:w-2/3 lg:w-1/2 rounded-2xl shadow-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="font-semibold">EcoFinds AI Bot</div>
          <button onClick={onClose} className="px-3 py-1 rounded-xl text-green-200 border">Close</button>
        </div>
        <div className="h-60 overflow-auto bg-gray-50 p-3 rounded-md">
          {log.length===0 ? <div className="text-gray-500">Ask the AI bot about pricing, sustainability, search, or listing help.</div> : (
            log.map((e,i)=> (
              <div key={e.id} className="mb-2">
                <div className="text-sm text-gray-600">You: {e.from==='user' ? e.text : ''}{e.from==='user' ? '' : ''}</div>
                <div className={`text-sm font-medium ${e.from==='bot' ? '' : 'text-gray-700'}`}>{e.from==='user'? null : e.text}</div>
                {e.from==='user' && <div className="text-sm text-gray-600">{e.text}</div>}
              </div>
            ))
          )}
        </div>
        <div className="mt-3 flex gap-2">
          <input value={q} onChange={e=>setQ(e.target.value)} className="flex-1 border rounded-xl px-3 py-2" placeholder="Ask the EcoFinds bot..." />
          <button onClick={ask} className="px-4 py-2 rounded-2xl bg-emerald-600 text-white">Ask</button>
        </div>
      </div>
    </div>
  );
}

// --- Image Analyzer UI ---
function ImageAnalyzer({ imageUrl, onApply }) {
  const [result, setResult] = useState(null);
  const analyze = ()=>{
    const r = aiAnalyzeImageMock(imageUrl);
    setResult(r);
  };
  return (
    <div className="mt-3 bg-white border rounded-xl p-3">
      <div className="flex items-center gap-2">
        <div className="font-medium">Image Analyzer (prototype)</div>
        <div className="text-xs text-gray-500">Suggests tags, category, title & price</div>
      </div>
      <div className="mt-2 flex gap-2">
        <button onClick={analyze} className="px-3 py-1.5 rounded-xl border">Analyze Image</button>
        {result && <button onClick={()=>onApply(result)} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white">Apply Suggestions</button>}
      </div>
      {result && (
        <div className="mt-3 grid gap-1 text-sm">
          <div><strong>Tags:</strong> {result.tags.join(', ')}</div>
          <div><strong>Suggested Category:</strong> {result.suggestedCategory}</div>
          <div><strong>Suggested Title:</strong> {result.suggestedTitle}</div>
          <div><strong>Suggested Price:</strong> ₹ {result.suggestedPrice}</div>
        </div>
      )}
    </div>
  );
}

// --- Main app pages (adapted & extended) ---

function LoginPage({ onSignup, onLogin }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [err, setErr] = useState("");
  const submit = () => {
    try {
      setErr("");
      if (mode === "login") onLogin({ email, password });
      else onSignup({ email, password, username });
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <div className="min-h-screen grid place-items-center bg-gradient-to-b from-emerald-50 to-white">
      <div className="w-full max-w-md bg-white border rounded-3xl p-8 shadow-sm">
        <div className="flex items-center gap-2 mb-6">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-2xl bg-emerald-600 text-white font-bold">E</span>
          <div>
            <div className="text-xl font-semibold">EcoFinds</div>
            <div className="text-xs text-emerald-700">Sustainable second-hand</div>
          </div>
        </div>
        <h2 className="text-xl font-semibold mb-4">{mode === "login" ? "Log in" : "Create account"}</h2>
        {mode === "signup" && (
          <div className="mb-3">
            <label className="block text-sm font-medium mb-1">Username</label>
            <input value={username} onChange={e=>setUsername(e.target.value)} className="w-full border rounded-xl px-3 py-2" placeholder="Your display name" />
          </div>
        )}
        <div className="mb-3">
          <label className="block text-sm font-medium mb-1">Email</label>
          <input value={email} onChange={e=>setEmail(e.target.value)} className="w-full border rounded-xl px-3 py-2" placeholder="you@example.com" />
        </div>
        <div className="mb-4">
          <label className="block text-sm font-medium mb-1">Password</label>
          <input type="password" value={password} onChange={e=>setPassword(e.target.value)} className="w-full border rounded-xl px-3 py-2" placeholder="••••••••" />
        </div>
        {err && <div className="text-red-600 text-sm mb-3">{err}</div>}
        <button onClick={submit} className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-medium hover:bg-emerald-700">{mode === "login" ? "Log in" : "Sign up"}</button>
        <div className="text-sm text-center mt-4">
          {mode === "login" ? (
            <>New here? <button className="text-emerald-700 font-medium" onClick={()=>setMode("signup")}>Create an account</button></>
          ) : (
            <>Already have an account? <button className="text-emerald-700 font-medium" onClick={()=>setMode("login")}>Log in</button></>
          )}
        </div>
        <p className="text-[11px] text-gray-500 mt-4">Demo only. Passwords are stored locally (insecure) to keep the prototype simple.</p>
      </div>
    </div>
  );
}

function FeedPage({ listings, onAdd, onOpen, search, category, onRoute, me, addToCart, openAIBot, onVoice }) {
  const filtered = search ? aiSmartSearch(search, listings).filter(l => !category || l.category === category) : listings.filter(l => !category || l.category === category);

  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-semibold">Discover pre-loved items</h1>
        <div className="flex items-center gap-2">
          <button onClick={onAdd} className="inline-flex items-center gap-2 px-3 py-2 rounded-2xl bg-emerald-600 text-white hover:bg-emerald-700"><Plus className="w-4 h-4"/> Add Listing</button>
          <button onClick={openAIBot} className="px-3 py-2 rounded-2xl border text-white">AI Bot</button>
          <button onClick={onVoice} className="px-3 py-2 rounded-2xl border text-white">Voice Search</button>
        </div>
      </div>
      {filtered.length === 0 ? (
        <div className="text-gray-500">No items match your filters. Try clearing search or category.</div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(l => (
            <article key={l.id} className="border rounded-2xl overflow-hidden bg-white hover:shadow">
              <img src={l.image || placeholderImg} alt="item" className="w-full h-44 object-cover"/>
              <div className="p-3">
                <div className="font-medium truncate text-black" title={l.title}>{l.title}</div>
                <div className="text-emerald-700 font-semibold">₹ {Number(l.price||0).toLocaleString()}</div>
                <div className="text-xs text-black">{l.category}</div>
                <div className="flex items-center gap-2 mt-3">
                  <button onClick={()=>onOpen(l.id)} className="px-3 py-1.5 rounded-xl border text-white">View</button>
                  <button onClick={()=>addToCart(l.id)} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700">Add to Cart</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <div className="mt-8">
        <h2 className="text-lg font-semibold mb-2">Recommended for you</h2>
        <RecommendationStrip listings={listings} me={me} />
      </div>
    </section>
  );
}

function RecommendationStrip({ listings, me }) {
  const top = useMemo(() => {
    if (!me) return listings.slice(0,6);
    const myCatCount = {};
    const purchases = readLS(LS_KEYS.purchases, []);
    purchases.filter(p=>p.userId===me.id).forEach(p=>{
      const l = listings.find(x=>x.id===p.listingId);
      if (l) myCatCount[l.category] = (myCatCount[l.category]||0)+1;
    });
    const favCat = Object.keys(myCatCount).sort((a,b)=>myCatCount[b]-myCatCount[a])[0];
    if (favCat) return listings.filter(l=>l.category===favCat).slice(0,6);
    return listings.slice(0,6);
  }, [listings, me]);

  return (
    <div className="flex gap-3 overflow-auto pb-2">
      {top.map(l => (
        <div key={l.id} className="w-56 flex-shrink-0 border rounded-2xl bg-white p-2">
          <img src={l.image || placeholderImg} alt="rec" className="w-full h-32 object-cover rounded-xl" />
          <div className="font-medium truncate text-black" title={l.title}>{l.title}</div>
          <div className="text-emerald-700 font-semibold">₹ {Number(l.price||0).toLocaleString()}</div>
        </div>
      ))}
    </div>
  );
}

function AddEditListing({ initial, onBack, onSubmit }) {
  const [title, setTitle] = useState(initial?.title || "");
  const [category, setCategory] = useState(initial?.category || "Clothing");
  const [description, setDescription] = useState(initial?.description || "");
  const [price, setPrice] = useState(initial?.price || "");
  const [image, setImage] = useState(initial?.image || placeholderImg);
  const allListings = readLS(LS_KEYS.listings, []);

  const submit = () => {
    if (!title || !price) return alert("Title and price are required.");
    const listing = { title, category, description, price, image };
    const score = fraudScore(listing, allListings);
    if (score >= 3) {
      if (!confirm("This listing looks potentially suspicious (possible duplicate or too-low price). Are you sure you want to submit?")) return;
    }
    onSubmit(listing);
  };

  const handleSuggestPrice = () => {
    const suggested = aiSuggestPrice({ title, category, description, price }, allListings);
    setPrice(suggested);
    alert(`Suggested price: ₹ ${suggested}`);
  };
  const handleAutoDesc = () => {
    const desc = aiAutoFillDescription(title || "Item", category);
    setDescription(desc);
  };

  const handleApplyImage = (result) => {
    if (!result) return;
    setCategory(result.suggestedCategory);
    setTitle(result.suggestedTitle);
    setDescription(result.suggestedDescription);
    setPrice(result.suggestedPrice);
  };

  return (
    <section className="max-w-2xl">
      <div className="flex items-center gap-2 mb-4">
        <button onClick={onBack} className="p-2 rounded-xl border "><Back className="w-5 h-5"/></button>
        <h1 className="text-2xl font-semibold">{initial?"Edit Listing":"Add New Product"}</h1>
      </div>

      <div className="grid gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">Product Title</label>
          <input value={title} onChange={e=>setTitle(e.target.value)} className="w-full border rounded-xl px-3 py-2" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Category</label>
          <select value={category} onChange={e=>setCategory(e.target.value)} className="w-full border rounded-xl px-3 py-2">
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Description</label>
          <textarea value={description} onChange={e=>setDescription(e.target.value)} className="w-full border rounded-xl px-3 py-2" rows={4} />
          <div className="mt-2 flex gap-2">
            <button onClick={handleAutoDesc} className="px-3 py-1.5 rounded-xl border">AI: Autofill Description</button>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Price (₹)</label>
          <input type="number" value={price} onChange={e=>setPrice(e.target.value)} className="w-full border rounded-xl px-3 py-2" />
          <div className="mt-2 flex gap-2">
            <button onClick={handleSuggestPrice} className="px-3 py-1.5 rounded-xl border">AI: Suggest Price</button>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Image (Placeholder URL)</label>
          <div className="flex gap-2">
            <input value={image} onChange={e=>setImage(e.target.value)} className="flex-1 border rounded-xl px-3 py-2" />
            <button type="button" onClick={()=>setImage(placeholderImg)} className="px-3 py-2 rounded-xl border">Use Default</button>
          </div>
          <img src={image} alt="preview" className="mt-2 w-full max-h-60 object-cover rounded-xl border" />
          <ImageAnalyzer imageUrl={image} onApply={handleApplyImage} />
        </div>
        <div className="pt-2">
          <button onClick={submit} className="px-4 py-2 rounded-2xl bg-emerald-600 text-white hover:bg-emerald-700">{initial?"Save Changes":"Submit Listing"}</button>
        </div>
      </div>
    </section>
  );
}

function MyListingsPage({ myListings, onAdd, onEdit, onDelete }) {
  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-semibold">My Listings</h1>
        <button onClick={onAdd} className="inline-flex items-center gap-2 px-3 py-2 rounded-2xl bg-emerald-600 text-white hover:bg-emerald-700"><Plus className="w-4 h-4"/> Add Listing</button>
      </div>
      {myListings.length === 0 ? (
        <div className="text-gray-500">You haven't listed anything yet.</div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {myListings.map(l => (
            <article key={l.id} className="border rounded-2xl overflow-hidden bg-black hover:shadow">
              <img src={l.image || placeholderImg} alt="item" className="w-full h-44 object-cover"/>
              <div className="p-3">
               <div className="mt-2 font-medium truncate text-black">{l.title}</div>
                <div className="text-emerald-700 font-semibold">₹ {Number(l.price||0).toLocaleString()}</div>
                <div className="text-xs text-gray-500">{l.category}</div>
                <div className="flex items-center gap-2 mt-3">
                  <button onClick={()=>onEdit(l)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border hover:bg-emerald-50"><Pencil className="w-4 h-4"/> Edit</button>
                  <button onClick={()=>onOpen(l.id)} className="px-3 py-1.5 rounded-xl border text-black">View</button><button onClick={()=>onDelete(l.id)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-red-600 hover:bg-red-50"><Trash className="w-4 h-4"/> Delete</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function ProductDetail({ listing, onBack, addToCart, store }) {
  if (!listing) return null;
  const recs = aiRecommend(listing, readLS(LS_KEYS.listings, []));
  const co2 = sustainabilityImpact(listing);
  const offers = readLS(LS_KEYS.offers, []).filter(o=>o.listingId===listing.id);
  const me = store.me;
  const isOwner = me?.id === listing.ownerId;
  const [offerAmt, setOfferAmt] = useState("");

  const makeOffer = ()=>{
    if (!me) return alert('Login to make offers');
    const o = store.makeOffer(listing.id, me.id, Number(offerAmt));
    alert('Offer submitted');
    setOfferAmt("");
  };

  const ownerRespond = (offerId, resp)=>{
    store.respondOffer(offerId, resp);
  };

  return (
    <section className="max-w-3xl">
      <div className="flex items-center gap-2 mb-4">
        <button onClick={onBack} className="p-2 rounded-xl border "><Back className="w-5 h-5"/></button>
        <h1 className="text-2xl font-semibold">Product Details</h1>
      </div>
      <div className="grid md:grid-cols-2 gap-6 bg-white border rounded-3xl p-4">
        <img src={listing.image || placeholderImg} alt="product" className="w-full h-72 object-cover rounded-2xl"/>
        <div>
          <h2 className="text-xl font-semibold">{listing.title}</h2>
          <div className="text-emerald-700 text-lg font-semibold mt-1">₹ {Number(listing.price||0).toLocaleString()}</div>
          <div className="text-sm text-gray-500">{listing.category}</div>
          <p className="mt-3 text-gray-700 whitespace-pre-wrap">{listing.description || "No description provided."}</p>
          <div className="mt-4 flex gap-2">
            <button onClick={()=>addToCart(listing.id)} className="px-4 py-2 rounded-2xl bg-emerald-600 text-white hover:bg-emerald-700">Add to Cart</button>
            <button onClick={()=>navigator.clipboard.writeText(window.location.href)} className="px-4 py-2 rounded-2xl border">Share</button>
          </div>

          <div className="mt-4 p-3 bg-emerald-50 rounded-xl">
            <div className="text-sm">Estimated CO₂ saved by buying second-hand:</div>
            <div className="text-emerald-700 font-semibold">{co2} kg CO₂</div>
            <div className="text-xs text-gray-500">(Prototype estimate — replace with a lifecycle analysis for production.)</div>
          </div>

          <div className="mt-4 border p-3 rounded-xl">
            <div className="font-medium mb-2">Make an offer / Negotiate</div>
            { !isOwner ? (
              <div className="flex gap-2">
                <input value={offerAmt} onChange={e=>setOfferAmt(e.target.value)} placeholder="Your offer (₹)" className="flex-1 border rounded-xl px-3 py-2" />
                <button onClick={makeOffer} className="px-3 py-2 rounded-xl bg-emerald-600 text-white">Submit</button>
              </div>
            ) : (
              <div>
                <div className="text-sm text-gray-600 mb-2">Offers for your listing:</div>
                {offers.length===0 ? <div className="text-gray-500">No offers yet</div> : offers.map(o=> (
                  <div key={o.id} className="flex items-center justify-between gap-2 mb-2 bg-white p-2 rounded-xl border">
                    <div>
                      <div className="font-medium">₹ {o.amount}</div>
                      <div className="text-xs text-gray-500">From: {o.buyerId} • {o.status}</div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={()=>ownerRespond(o.id, 'accepted')} className="px-3 py-1.5 rounded-xl bg-green-400 text-white">Accept</button>
                      <button onClick={()=>ownerRespond(o.id, 'rejected')} className="px-3 py-1.5 rounded-xl border">Reject</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      </div>

      {recs.length>0 && (
        <div className="mt-6">
          <h3 className="font-semibold mb-2">Similar items you may like</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recs.map(r=> (
              <div key={r.id} className="border rounded-2xl overflow-hidden bg-white">
                <img src={r.image||placeholderImg} className="w-full h-36 object-cover" alt="rec" />
                <div className="p-2">
                  <div className="font-medium truncate">{r.title}</div>
                  <div className="text-emerald-700">₹ {Number(r.price||0).toLocaleString()}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Dashboard({ me, onUpdate, onLogout }) {
  const [username, setUsername] = useState(me.username || "");
  const [email, setEmail] = useState(me.email || "");
  const [avatar, setAvatar] = useState(me.avatar || "");
  const [aiEnabled, setAiEnabled] = useState(true);
  const save = () => onUpdate({ username, email, avatar });
  return (

    <section className="max-w-2xl">
      <h1 className="text-2xl font-semibold mb-4">Your Dashboard</h1>
      <div className="bg-green border rounded-3xl p-4 grid gap-4">
        <div className="flex items-center gap-4">
          <img src={avatar} alt="avatar" className="w-16 h-16 rounded-2xl border object-cover"/>
          <div>
            <div className="text-lg font-medium">{username}</div>
            <div className="text-sm text-gray-500">{email}</div>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Username</label>
          <input value={username} onChange={e=>setUsername(e.target.value)} className="w-full border rounded-xl px-3 py-2" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Email</label>
          <input value={email} onChange={e=>setEmail(e.target.value)} className="w-full border rounded-xl px-3 py-2" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Avatar URL</label>
          <input value={avatar} onChange={e=>setAvatar(e.target.value)} className="w-full border rounded-xl px-3 py-2" />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm">Enable AI features</label>
          <input type="checkbox" checked={aiEnabled} onChange={e=>setAiEnabled(e.target.checked)} />
        </div>
        <div className="flex gap-2">
          <button onClick={save} className="px-4 py-2 rounded-2xl bg-green-200 text-white hover:bg-green-400">Save Changes</button>
          <button onClick={onLogout} className="px-4 py-2 rounded-2xl border text-green-200 hover:bg-green-400">Log out</button>
        </div>
        <div className="text-xs text-gray-500">AI features are prototype-only and run locally. For production connect to an AI API (OpenAI, HuggingFace, etc.).</div>
      </div>
    </section>
  );
}

function CartPage({ items, listingsMap, onRemove, onCheckout }) {
  const total = items.reduce((sum, c) => sum + Number(listingsMap[c.listingId]?.price || 0), 0);
  return (
    <section>
      <h1 className="text-2xl font-semibold mb-4">Your Cart</h1>
      {items.length === 0 ? (
        <div className="text-gray-500">Your cart is empty.</div>
      ) : (
        <div className="grid gap-3">
          {items.map(c => {
            const l = listingsMap[c.listingId];
            if (!l) return null;
            return (
              <div key={c.id} className="flex gap-3 bg-green-200 border rounded-2xl p-3 items-center">
                <img src={l.image || placeholderImg} alt="item" className="w-24 h-24 object-cover rounded-xl"/>
                <div className="flex-1">
                 <div className="font-medium truncate text-black" title={l.title}>{l.title}</div>
                  <div className="text-sm text-gray-500">{l.category}</div>
                </div>
                <div className="text-emerald-700 font-semibold mr-2">₹ {Number(l.price||0).toLocaleString()}</div>
                <button onClick={()=>onRemove(c.id)} className="px-3 py-1.5 rounded-xl border text-white">Remove</button>
              </div>
            );
          })}
        </div>
      )}
      <div className="mt-4 flex items-center justify-between">
        <div className="text-lg font-semibold">Total: ₹ {Number(total).toLocaleString()}</div>
        <button disabled={items.length===0} onClick={onCheckout} className="px-4 py-2 rounded-2xl bg-emerald-600 text-white disabled:opacity-50">Checkout</button>
      </div>
    </section>
  );
}

function PurchasesPage({ items, listingsMap }) {
  return (
    <section>
      <h1 className="text-2xl font-semibold mb-4">Previous Purchases</h1>
      {items.length === 0 ? (
        <div className="text-gray-500">No purchases yet.</div>
      ) : (
        <div className="grid gap-3">
          {items.map(p => {
            const l = listingsMap[p.listingId];
            if (!l) return null;
            return (
              <div key={p.id} className="flex gap-3 bg-green-200 border rounded-2xl p-3 items-center">
                <img src={l.image || placeholderImg} alt="item" className="w-24 h-24 object-cover rounded-xl"/>
                <div className="flex-1">
                 <h2 className="text-xl font-semibold text-black">{listing.title}</h2>
                  <div className="text-sm text-gray-500">{l.category}</div>
                  <div className="text-xs text-gray-500">Purchased on {new Date(p.purchasedAt).toLocaleString()}</div>
                </div>
                <div className="text-emerald-700 font-semibold mr-2">₹ {Number(l.price||0).toLocaleString()}</div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// --- Main App (Router) ---
export default function App() {
  const store = useEcoStore();
  const { listings, me } = store;

  useEffect(() => {
    if (listings.length === 0) {
      const sample = [
        { title: "Vintage Denim Jacket", category: "Clothing", description: "Gently used, size M.", price: 1200, image: "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?q=80&w=1200&auto=format&fit=crop" },
        { title: "Kindle Paperwhite (10th Gen)", category: "Electronics", description: "Works great, includes cover.", price: 4500, image: "https://images.unsplash.com/photo-1515879218367-8466d910aaa4?q=80&w=1200&auto=format&fit=crop" },
        { title: "Solid Wood Study Chair", category: "Furniture", description: "Sturdy and comfortable.", price: 2200, image: "https://images.unsplash.com/photo-1493666438817-866a91353ca9?q=80&w=1200&auto=format&fit=crop" },
        { title: "Introduction to JavaScript Book", category: "Books", description: "Excellent condition, great for beginners.", price: 750, image: "https://images.unsplash.com/photo-1589326402357-1234c898c11e?q=80&w=1200&auto=format&fit=crop" },
        { title: "Classic Table Lamp", category: "Other", description: "Minimalist design, perfect for a desk.", price: 900, image: "https://images.unsplash.com/photo-1563603403-12502f67645d?q=80&w=1200&auto=format&fit=crop" },
        { title: "Running Shoes", category: "Clothing", description: "Lightly used, size 9.", price: 1500, image: "https://images.unsplash.com/photo-1542291026-72d8a0f8b1e4?q=80&w=1200&auto=format&fit=crop" }
      ];
      const ownerId = "seed-owner";
      const seeded = sample.map(s => ({ id: uid(), ownerId, createdAt: Date.now(), ...s }));
      writeLS(LS_KEYS.listings, seeded);
      window.location.reload();
    }
  }, []);

  const [route, setRoute] = useState(store.me ? "feed" : "login");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [editing, setEditing] = useState(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [botOpen, setBotOpen] = useState(false);
  const listingsMap = useMemo(() => Object.fromEntries(store.listings.map(l => [l.id, l])), [store.listings]);

  const go = (r) => setRoute(r);
  const openAIBot = () => setBotOpen(true);
  const closeAIBot = () => setBotOpen(false);
  const openAiAssistant = () => setAiOpen(true);
  const closeAiAssistant = () => setAiOpen(false);

  const handleVoiceResult = (text) => {
    setSearch(text);
    if (!route || route === 'login') setRoute('feed');
  };

  if (!me) {
    return <LoginPage onLogin={store.login} onSignup={store.signup} />;
  }

  return (
  <div className="min-h-screen bg-gradient-to-b from-green-200 via-green-300 to-green-500 text-white">
  <header className="sticky top-0 z-20 bg-green-600 backdrop-blur border-b border-green-700">
    <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap md:flex-nowrap items-center gap-3">

      {/* Logo */}
      <div
        className="flex items-center gap-2 cursor-pointer"
        onClick={() => go("feed")}
      >
        <span className="inline-flex items-center justify-center w-9 h-9 rounded-2xl bg-emerald-800 text-white font-bold">
          E
        </span>
        <div>
          <div className="text-lg font-semibold leading-4">EcoFinds</div>
          <div className="text-[11px] text-green-200">
            Buy pre-loved, save the planet
          </div>
        </div>
      </div>

      {/* Search + Voice */}
      <div className="flex-1 flex items-center gap-2 w-full md:w-auto mt-3 md:mt-0">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by title... (Smart Search enabled)"
          className="w-full border border-green-400 rounded-xl px-3 py-2 text-green-900 focus:outline-none focus:ring-2 focus:ring-green-200"
        />
        <VoiceSearch onResult={handleVoiceResult} />
      </div>

      {/* Navigation */}
      <nav className="flex flex-wrap md:flex-nowrap items-center gap-2 mt-3 md:mt-0 w-full md:w-auto">
        <button
          onClick={() => go("cart")}
          className="relative p-2 rounded-xl hover:bg-green-700 transition"
          title="Cart"
        >
          <CartIcon className="w-6 h-6 text-white" />
          {store.myCartItems.length > 0 && (
            <span className="absolute -top-1 -right-1 bg-green text-green-700 font-bold text-xs px-1.5 rounded-full">
              {store.myCartItems.length}
            </span>
          )}
        </button>
        <button
          onClick={() => go("purchases")}
          className="px-3 py-1.5 rounded-xl bg-green-500 hover:bg-green-700 transition"
        >
          Purchases
        </button>
        <button
          onClick={() => go("mylistings")}
          className="px-3 py-1.5 rounded-xl bg-green-500 hover:bg-green-700 transition"
        >
          My Listings
        </button>
        <button
          onClick={() => go("dashboard")}
          className="px-3 py-1.5 rounded-xl bg-green-500 hover:bg-green-700 transition"
        >
          Dashboard
        </button>
        <button
          onClick={openAIBot}
          className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-900 transition"
        >
          AI Bot
        </button>
      </nav>
    </div>
  </header>

  {/* Main */}
  <main className="max-w-6xl mx-auto px-4 py-6">
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <CategoryPills value={category} onChange={setCategory} />
      <div className="ml-auto" />
      <button
        onClick={() => go("add")}
        className="inline-flex items-center gap-2 px-3 py-2 rounded-2xl bg-emerald-700 hover:bg-emerald-900 text-white transition"
      >
        <Plus className="w-4 h-4" /> New Listing
      </button>
    </div>




        {route === "feed" && (
          <FeedPage
            listings={store.listings}
            onAdd={()=>go("add")}
            onOpen={(id)=>{ window.scrollTo({top:0, behavior:"smooth"}); setRoute({ name: "detail", id }); }}
            search={search}
            category={category}
            onRoute={go}
            me={me}
            addToCart={store.addToCart}
            openAIBot={openAIBot}
            onVoice={()=>{/* handled by VoiceSearch in header */}}
          />
        )}

        {route === "add" && (
          <AddEditListing
            onBack={()=>go("feed")}
            onSubmit={(data)=>{ const id = store.addListing(data); setRoute("mylistings"); }}
          />
        )}

        {typeof route === "object" && route?.name === "detail" && (
          <ProductDetail listing={listingsMap[route.id]} onBack={()=>go("feed")} addToCart={store.addToCart} store={store} />
        )}

        {route === "mylistings" && (
          <MyListingsPage
            myListings={store.listings.filter(l => l.ownerId === me.id)}
            onAdd={()=>go("add")}
            onEdit={(l)=>{ setEditing(l); go("edit"); }}
            onDelete={store.deleteListing}
          />
        )}

        {route === "edit" && (
          <AddEditListing
            initial={editing}
            onBack={()=>go("mylistings")}
            onSubmit={(data)=>{ store.updateListing(editing.id, data); setEditing(null); go("mylistings"); }}
          />
        )}

        {route === "dashboard" && (
          <Dashboard me={me} onUpdate={store.updateProfile} onLogout={store.logout} />
        )}

        {route === "cart" && (
          <CartPage items={store.myCartItems} listingsMap={listingsMap} onRemove={store.removeFromCart} onCheckout={()=>{ store.checkout(); alert("Checkout complete! (demo)"); }} />
        )}

        {route === "purchases" && (
          <PurchasesPage items={store.myPurchases} listingsMap={listingsMap} />
        )}
      </main>

  <div class="flex-grow">
      <footer className="text-center py-4 text-gray-800 mt-9 text-white fixed-bottom-0">© {new Date().getFullYear()} EcoFinds • Built for hackathon demo • Local storage only</footer>
</div>
      <AIBot open={botOpen} onClose={closeAIBot} onSendToBackend={async (q)=>{
        // If you later add a backend route /api/chat that proxies to OpenAI / other LLM,
        // this function can call it and return the text response. For now, return null to use local bot.
        try {
          const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: q }) });
          if (!res.ok) throw new Error('No backend');
          const j = await res.json();
          return j.answer || j.text || null;
        } catch (e) {
          return null;
        }
      }} />
    </div>
  );
}
// Simple CategoryPills component
function CategoryPills({ value, onChange }) {
  const categories = ["All", "Clothing", "Electronics", "Furniture", "Books", "Other"];

  return (
    <div className="flex gap-2 flex-wrap">
      {categories.map((cat) => (
        <button
          key={cat}
          onClick={() => onChange(cat)}
          className={`px-3 py-1.5 rounded-full border ${
            value === cat
              ? "bg-emerald-600 text-white border-emerald-700"
              : "bg-white text-gray-700 border-gray-300"
          } hover:bg-emerald-100`}
        >
          {cat}
        </button>
      ))}
    </div>
  );
}

