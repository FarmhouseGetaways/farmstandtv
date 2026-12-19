/* Christmas Crawl Digital Map — December 19 & 20, 2026 (21 participating stands) */
(function () {
  var CRAWL_STANDS = [
  {
    "name": "Mini Barn Market",
    "address": "17111 Whirlwind Ln, Ramona, CA 92065",
    "phone": "(760) 232-6999",
    "website": "https://minibarnmarket.com",
    "lat": 33.0217514,
    "lng": -116.9316667,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "The Lodge",
    "address": "17753 Dos Picos Park Rd, Ramona, CA 92065",
    "phone": "(760) 440-8881",
    "website": "https://thelodgefarmstand.com",
    "lat": 32.996741,
    "lng": -116.945589,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Amor Mi Vida Farm",
    "address": "18585 Oak Ridge Ln, Ramona, CA 92065",
    "phone": "(760) 445-2673",
    "website": "",
    "lat": 33.0366981,
    "lng": -116.8238029,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "California Farm Life",
    "address": "18409 Rangeland Rd, Ramona, CA 92065",
    "phone": "(760) 789-7201",
    "website": "",
    "lat": 33.0514903,
    "lng": -116.9309207,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Early Light Farms",
    "address": "23162 Sageland Dr, Ramona, CA 92065",
    "phone": "",
    "website": "",
    "lat": 33.0377464,
    "lng": -116.8150852,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Happy Homestead",
    "address": "312 Highway 78, Ramona, CA 92065",
    "phone": "(760) 315-6193",
    "website": "",
    "lat": 33.0520769,
    "lng": -116.8521811,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Heart Mama Brew",
    "address": "416 12th St, Ramona, CA 92065",
    "phone": "(760) 440-4279",
    "website": "",
    "lat": 33.0392236,
    "lng": -116.8707921,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Homestead Headquarters",
    "address": "3342 Main Street, Ramona, CA 92065",
    "phone": "(760) 870-5102",
    "website": "",
    "lat": 33.014287,
    "lng": -116.9066391,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Indian Iron Farms",
    "address": "18333 Old Carousel Ranch Road, Ramona, CA 92065",
    "phone": "(619) 368-6777",
    "website": "",
    "lat": 33.0135807,
    "lng": -116.9312307,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "La Hacienda Farm Stand",
    "address": "16976 Highland Valley Road, Ramona, CA 92065",
    "phone": "",
    "website": "",
    "lat": 33.033605,
    "lng": -116.9599368,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Little Farm Pets",
    "address": "18453 Chablis Rd, Ramona, CA 92065",
    "phone": "(858) 952-4350",
    "website": "",
    "lat": 33.016279,
    "lng": -116.931177,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Magnolia Lane Market",
    "address": "130 Magnolia Ave, Ramona, CA 92065",
    "phone": "",
    "website": "",
    "lat": 33.0516902,
    "lng": -116.8452032,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Meyers Homestead",
    "address": "1255 Hanson Lane, Ramona, CA 92065",
    "phone": "(619) 651-0591",
    "website": "",
    "lat": 33.026124,
    "lng": -116.865803,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "MMM Farm Stand",
    "address": "2940 Duck Pond Ln, Ramona, CA 92065",
    "phone": "",
    "website": "",
    "lat": 32.9947045,
    "lng": -116.8965113,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Olive & Oak Bakery",
    "address": "737 Olive St, Ramona, CA 92065",
    "phone": "(619) 635-9228",
    "website": "",
    "lat": 33.047623,
    "lng": -116.8673242,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Rad Living Ranch",
    "address": "16796 Highland Valley Rd, Ramona, CA 92065",
    "phone": "",
    "website": "",
    "lat": 33.03124,
    "lng": -116.965934,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Sophia's Sweet & Savory Kitchen",
    "address": "814 8th Street, Ramona, CA 92065",
    "phone": "(760) 445-3658",
    "website": "",
    "lat": 33.039415,
    "lng": -116.861582,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Sweet Heart Farms",
    "address": "2238 San Vicente Road, Ramona, CA 92065",
    "phone": "(858) 335-5369",
    "website": "",
    "lat": 33.012514,
    "lng": -116.865841,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "The Coop Farm Stand",
    "address": "3323 Dye Rd, Corner of Dye Rd and Lansdown, Ramona, CA 92065",
    "phone": "(858) 442-1891",
    "website": "",
    "lat": 33.0106976,
    "lng": -116.9059623,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "The Corner Coop and Bakery",
    "address": "1424 Welsh Way, Ramona, CA 92065",
    "phone": "",
    "website": "",
    "lat": 33.0247051,
    "lng": -116.8703705,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  },
  {
    "name": "Wild Hearts Bakery",
    "address": "1317 Washington Street, Ramona, CA 92065",
    "phone": "",
    "website": "",
    "lat": 33.073581,
    "lng": -116.881603,
    "hours": "Dec 19–20, 9 AM – 5 PM"
  }
];

  var LANDMARKS = "/data/landmarks.json";
  var ROADS     = "/data/roads.json";
  var CENTER    = [33.0300, -116.8850];
  var ZOOM      = 12;

  var OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  var STYLES = {
    streets: {
      label: "Streets",
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attrib: OSM_ATTR, max: 19
    },
    terrain: {
      label: "Terrain",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
      attrib: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ, USGS, NOAA', max: 19
    },
    satellite: {
      label: "Satellite",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attrib: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics', max: 19
    }
  };
  var DEFAULT_STYLE = "streets";

  var GLYPH = {
    peak:     '<path d="M2 17 L8 6 L12 12 L15 8 L20 17 Z"/>',
    park:     '<path d="M11 20v-4M11 16 L5 16 L11 3 L17 16 Z"/>',
    water:    '<path d="M11 3 C 6 10, 4 13, 4 15 a7 7 0 0 0 14 0 c0-2-2-5-7-12z"/>',
    museum:   '<path d="M2 9 L11 3 L20 9 Z M4 10v8M8.5 10v8M13.5 10v8M18 10v8M2 19h18"/>',
    castle:   '<path d="M3 20V7l3 2 2.5-3 2.5 3 2.5-3 2.5 3 3-2v13z"/>',
    wildlife: '<path d="M11 20c-4 0-6-2-6-4 0-3 2-5 6-5s6 2 6 5c0 2-2 4-6 4z M5 6.5a2 2 0 1 1 0 .01 M17 6.5a2 2 0 1 1 0 .01"/>',
    air:      '<path d="M2 12 L20 5 L16 12 L20 19 Z"/>',
    sign:     '<path d="M11 21V10M4 4h11l3 3-3 3H4z"/>',
    place:    '<circle cx="11" cy="11" r="5"/>'
  };

  function landmarkIcon(kind) {
    var g = GLYPH[kind] || GLYPH.place;
    return L.divIcon({
      className: "lmark",
      html: '<span class="lmark-dot"><svg viewBox="0 0 22 22" aria-hidden="true">' + g + "</svg></span>",
      iconSize: [26, 26], iconAnchor: [13, 13]
    });
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function telHref(phone) {
    var digits = String(phone || "").replace(/[^\d+]/g, "");
    return digits ? "tel:" + digits : "";
  }

  function directionsUrl(s) {
    if (s.lat != null && s.lng != null) {
      return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(s.lat + "," + s.lng);
    }
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(s.address || s.name);
  }

  function pinIcon() {
    return L.divIcon({
      className: "fspin",
      html: '<span class="fspin-dot"></span>',
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });
  }

  function popupHtml(s) {
    var h = '<div class="pop"><h3>' + esc(s.name) + '</h3>';
    if (s.address) h += '<p class="pop-addr">' + esc(s.address) + '</p>';
    if (s.phone) h += '<p class="pop-meta"><a href="' + esc(telHref(s.phone)) + '">' + esc(s.phone) + '</a></p>';
    if (s.hours) h += '<p class="pop-meta">' + esc(s.hours) + '</p>';
    h += '<p class="pop-links"><a href="' + esc(directionsUrl(s)) + '" target="_blank" rel="noopener">Directions</a>';
    if (s.website) h += ' &middot; <a href="' + esc(s.website) + '" target="_blank" rel="noopener">Website</a>';
    h += '</p></div>';
    return h;
  }

  function init() {
    var mapEl = document.getElementById("fsmap");
    if (!mapEl || typeof L === "undefined") return;

    var map = L.map(mapEl, { scrollWheelZoom: false }).setView(CENTER, ZOOM);
    var tileLayer = null;
    var showLabels = false;
    var query = "";
    var markerByName = {};

    function setStyle(key) {
      var st = STYLES[key] || STYLES[DEFAULT_STYLE];
      if (tileLayer) map.removeLayer(tileLayer);
      tileLayer = L.tileLayer(st.url, { attribution: st.attrib, maxZoom: st.max }).addTo(map);
      var box = document.getElementById("fsstyles");
      if (box) {
        Array.prototype.forEach.call(box.querySelectorAll("button"), function (b) {
          b.classList.toggle("is-on", b.getAttribute("data-style") === key);
        });
      }
    }

    var stylesEl = document.getElementById("fsstyles");
    if (stylesEl) {
      Object.keys(STYLES).forEach(function (k) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fschip";
        btn.setAttribute("data-style", k);
        btn.textContent = STYLES[k].label;
        btn.addEventListener("click", function () { setStyle(k); });
        stylesEl.appendChild(btn);
      });
    }
    setStyle(DEFAULT_STYLE);

    fetch(ROADS).then(function (r) { return r.json(); }).then(function (d) {
      (d.roads || []).forEach(function (rd) {
        if (rd.coords && rd.coords.length > 1) {
          L.polyline(rd.coords, { color: "#b85c38", weight: 2.5, opacity: 0.45, interactive: false }).addTo(map);
        }
      });
    }).catch(function () {});

    var group = L.layerGroup().addTo(map);

    var lblBtn = document.getElementById("fslabels");
    if (lblBtn) {
      lblBtn.hidden = false;
      lblBtn.addEventListener("click", function () {
        showLabels = !showLabels;
        lblBtn.classList.toggle("is-on", showLabels);
        lblBtn.textContent = showLabels ? "Hide names" : "Show all names";
        render();
      });
    }

    var marks = L.layerGroup();
    fetch(LANDMARKS).then(function (r) { return r.json(); }).then(function (d) {
      (d.landmarks || []).forEach(function (p) {
        L.marker([p.lat, p.lng], { icon: landmarkIcon(p.kind), title: p.name })
          .bindTooltip(p.name, { permanent: true, direction: "right", offset: [12, 0], className: "map-label map-label-lm" })
          .bindPopup('<div class="pop"><h3>' + esc(p.name) + '</h3><p class="pop-links"><a href="https://www.google.com/maps/dir/?api=1&destination=' +
            encodeURIComponent(p.lat + "," + p.lng) + '" target="_blank" rel="noopener">Directions</a></p></div>')
          .addTo(marks);
      });
      var btn = document.getElementById("fslandmarks");
      if (btn) {
        btn.hidden = false;
        btn.addEventListener("click", function () {
          var on = map.hasLayer(marks);
          if (on) { map.removeLayer(marks); } else { marks.addTo(map); }
          btn.classList.toggle("is-on", !on);
        });
      }
    }).catch(function () {});

    var searchEl = document.getElementById("fssearch");
    if (searchEl) {
      searchEl.addEventListener("input", function () {
        query = (searchEl.value || "").trim().toLowerCase();
        render();
      });
    }

    function render() {
      group.clearLayers();
      markerByName = {};
      var list = CRAWL_STANDS.filter(function (s) {
        if (!query) return true;
        return (s.name + " " + s.address + " " + (s.phone || "")).toLowerCase().indexOf(query) !== -1;
      });

      var bounds = [];
      list.forEach(function (s) {
        if (s.lat != null && s.lng != null) {
          var m = L.marker([s.lat, s.lng], { icon: pinIcon(), title: s.name })
            .bindPopup(popupHtml(s));
          if (showLabels) {
            m.bindTooltip(s.name, { permanent: true, direction: "right", offset: [14, 0], className: "map-label" });
          } else {
            m.bindTooltip(s.name, { direction: "top", offset: [0, -12], className: "map-label" });
          }
          m.addTo(group);
          markerByName[s.name] = m;
          bounds.push([s.lat, s.lng]);
        }
      });

      if (bounds.length > 1 && !query) {
        map.fitBounds(bounds, { padding: [36, 36] });
      }

      var countEl = document.getElementById("fscount");
      if (countEl) {
        countEl.textContent = "Showing " + list.length + " of " + CRAWL_STANDS.length + " Christmas Crawl farm stands (Dec 19–20, 2026)";
      }

      var listEl = document.getElementById("fslist");
      if (listEl) {
        listEl.innerHTML = list.map(function (s) {
          var phoneHtml = s.phone
            ? '<p class="fscard-meta"><a href="' + esc(telHref(s.phone)) + '">' + esc(s.phone) + '</a></p>'
            : '';
          var webHtml = s.website
            ? ' &middot; <a href="' + esc(s.website) + '" target="_blank" rel="noopener">Website</a>'
            : '';
          return '<li class="fscard">' +
            '<h3>' + esc(s.name) + '</h3>' +
            '<p class="fscard-addr">' + esc(s.address) + '</p>' +
            phoneHtml +
            '<p class="fscard-links">' +
              '<a href="' + esc(directionsUrl(s)) + '" target="_blank" rel="noopener">Directions</a>' +
              ' &middot; <a href="#fsmap" data-focus="' + esc(s.name) + '">Show on map</a>' +
              webHtml +
            '</p></li>';
        }).join("");

        Array.prototype.forEach.call(listEl.querySelectorAll("[data-focus]"), function (a) {
          a.addEventListener("click", function (ev) {
            var nm = a.getAttribute("data-focus");
            var m = markerByName[nm];
            if (m) {
              ev.preventDefault();
              mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
              map.setView(m.getLatLng(), 15, { animate: true });
              m.openPopup();
            }
          });
        });
      }
    }

    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
