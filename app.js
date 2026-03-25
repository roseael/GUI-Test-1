
// --- GLOBAL STATE (The "Brain" variables) ---
const cache = new Map();
let currentController = null;
let debounceTimer = null;
let activeIndex = -1;
const API_KEY = '8aa90a420d63a721f39e7888321f10e1';

// --- DOM ELEMENTS ---
const input = document.getElementById('search-input');
const list = document.getElementById('results-list');
const template = document.getElementById('movie-card-template');
const container = document.getElementById('app-container');
const detailsPanel = document.getElementById('movie-details');
const detailsContent = document.getElementById('details-content');

// --- 1. INITIALIZATION ---
input.addEventListener('input', (e) => {
    const query = e.target.value.trim();
    activeIndex = -1; // Reset selection
    
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => handleSearch(query), 300);
});

document.getElementById('close-details').addEventListener('click', () => {
    detailsPanel.classList.add('hidden');
});

window.addEventListener('keydown', (e) => {
    const cards = list.querySelectorAll('.movie-card');
    if (!cards.length) return;

    if (e.key === 'ArrowDown') {
        activeIndex = Math.min(activeIndex + 1, cards.length - 1);
        updateActiveCard(cards);
    } else if (e.key === 'ArrowUp') {
        activeIndex = Math.max(activeIndex - 1, 0);
        updateActiveCard(cards);
    } else if (e.key === 'Enter' && activeIndex > -1) {
        cards[activeIndex].click();
    }
});

// --- 2. SEARCH LOGIC ---
async function handleSearch(query) {
    if (!query) {
        list.innerHTML = '';
        return;
    }

    // Cache Check
    if (cache.has(query)) {
        renderResults(cache.get(query), query);
        return;
    }

    // Abort Pattern
    if (currentController) currentController.abort();
    currentController = new AbortController();

    try {
        container.setAttribute('data-loading', 'true');
        const url = `https://api.themoviedb.org/3/search/movie?api_key=${API_KEY}&query=${encodeURIComponent(query)}`;
        
        const response = await fetch(url, { signal: currentController.signal });
        const data = await response.json();

        cache.set(query, data.results);
        renderResults(data.results, query);
    } catch (err) {
        if (err.name === 'AbortError') return;
        console.error(err);
    } finally {
        container.setAttribute('data-loading', 'false');
    }
}

// --- 3. RENDERING & PERFORMANCE ---
function renderResults(movies, query) {
    list.innerHTML = '';
    const fragment = new DocumentFragment();

    movies.forEach(movie => {
        const clone = template.content.cloneNode(true);
        const card = clone.querySelector('.movie-card');
        const titleContainer = clone.querySelector('.title');

        titleContainer.appendChild(buildHighlightedTitle(movie.title, query));
        
        card.addEventListener('click', () => showMovieDetails(movie.id));
        fragment.appendChild(clone);
    });

    list.appendChild(fragment);
}

// --- 4. SECURITY (XSS Hardening) ---
function buildHighlightedTitle(title, query) {
    const span = document.createElement('span');
    const idx = title.toLowerCase().indexOf(query.toLowerCase());

    if (idx === -1 || query === "") {
        span.textContent = title;
        return span;
    }

    const before = document.createTextNode(title.slice(0, idx));
    const match = document.createElement('span');
    const after = document.createTextNode(title.slice(idx + query.length));

    match.className = 'highlight';
    match.textContent = title.slice(idx, idx + query.length);

    span.appendChild(before);
    span.appendChild(match);
    span.appendChild(after);
    return span;
}

// --- 5. CONCURRENCY & RESILIENCE ---
async function showMovieDetails(movieId) {
    const baseUrl = `https://api.themoviedb.org/3/movie/${movieId}`;
    const endpoints = [
        `${baseUrl}?api_key=${API_KEY}`,
        `${baseUrl}/credits?api_key=${API_KEY}`,
        `${baseUrl}/videos?api_key=${API_KEY}`
    ];

    try {
        container.setAttribute('data-loading', 'true');
        const results = await Promise.allSettled(endpoints.map(url => fetch(url).then(r => r.json())));
        
        renderDetailsPanel(results);
    } catch (err) {
        console.error(err);
    } finally {
        container.setAttribute('data-loading', 'false');
    }
}

function renderDetailsPanel(results) {
    const [details, credits, videos] = results; // Get all 3 results
    detailsContent.innerHTML = ''; // Clear previous

    // 1. Description (Movie Details)
    if (details.status === 'fulfilled') {
        const movie = details.value;
        const h2 = document.createElement('h2');
        h2.textContent = movie.title;
        detailsContent.appendChild(h2);

        const p = document.createElement('p');
        p.textContent = movie.overview || "No description available.";
        detailsContent.appendChild(p);
    }

    // 2. Cast & Crew (Credits)
    if (credits.status === 'fulfilled') {
        // Get top 5 actors
        const cast = credits.value.cast.slice(0, 5).map(c => c.name).join(', ');
        const castEl = document.createElement('p');
        castEl.textContent = `Starring: ${cast}`;
        detailsContent.appendChild(castEl);

        // Find the Director in the crew array
        const director = credits.value.crew.find(person => person.job === 'Director');
        if (director) {
            const dirEl = document.createElement('p');
            dirEl.textContent = `Directed by: ${director.name}`;
            detailsContent.appendChild(dirEl);
        }
    } else {
        const err = document.createElement('p');
        err.textContent = "Cast and Crew information unavailable.";
        detailsContent.appendChild(err);
    }

    // 3. Trailer (Videos)
    if (videos.status === 'fulfilled' && videos.value.results.length > 0) {
        // Find the first YouTube trailer
        const trailer = videos.value.results.find(v => v.type === 'Trailer' && v.site === 'YouTube');
        if (trailer) {
            const link = document.createElement('a');
            link.href = `https://www.youtube.com/watch?v=${trailer.key}`;
            link.target = "_blank"; // Open in new tab
            link.textContent = "📺 Watch Trailer";
            link.className = "trailer-link"; // You can style this in CSS
            detailsContent.appendChild(link);
        }
    } else {
        const noVid = document.createElement('p');
        noVid.textContent = "No trailer available.";
        detailsContent.appendChild(noVid);
    }

    detailsPanel.classList.remove('hidden');
}

function updateActiveCard(cards) {
    cards.forEach((card, idx) => {
        card.classList.toggle('active', idx === activeIndex);
    });
    cards[activeIndex]?.scrollIntoView({ block: 'nearest' });
}