document.addEventListener("DOMContentLoaded", function () {
  // 1. Mobile navigation drawer & accordion dropdowns
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.querySelector(".main-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var isOpen = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(isOpen));
    });

    document.querySelectorAll(".main-nav > ul > li.has-dropdown").forEach(function (li) {
      var link = li.querySelector(":scope > a");
      if (link) {
        link.addEventListener("click", function (e) {
          if (window.innerWidth <= 920) {
            e.preventDefault();
            li.classList.toggle("open");
          }
        });
      }
    });
  }

  // 2. Hero background slideshow (homepage only)
  var heroSlides = document.querySelectorAll(".hero-slides .hero-slide");
  if (heroSlides.length > 1) {
    var currentSlide = 0;
    var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduceMotion) {
      setInterval(function () {
        heroSlides[currentSlide].classList.remove("active");
        currentSlide = (currentSlide + 1) % heroSlides.length;
        heroSlides[currentSlide].classList.add("active");
      }, 5500);
    }
  }

  // 3. Generic category filter helper (Berita, Pengajar, Fasiliti)
  function initFilter(groupName, listSelector, emptySelector, searchInputId) {
    var group = document.querySelector('[data-filter-group="' + groupName + '"]');
    var list = document.querySelector(listSelector);
    if (!group || !list) return;

    var buttons = group.querySelectorAll("[data-filter-btn]");
    var items = list.querySelectorAll("[data-category]");
    var empty = emptySelector ? document.querySelector(emptySelector) : null;
    var searchInput = searchInputId ? document.getElementById(searchInputId) : null;
    var activeCat = "Semua";

    function applyFilter() {
      var query = searchInput ? searchInput.value.trim().toLowerCase() : "";
      var visibleCount = 0;
      items.forEach(function (item) {
        var cat = item.getAttribute("data-category") || "";
        var searchBlob = item.getAttribute("data-search") || item.textContent.toLowerCase();
        var catOk = activeCat === "Semua" || cat.indexOf(activeCat) !== -1;
        var searchOk = !query || searchBlob.indexOf(query) !== -1;
        var show = catOk && searchOk;
        item.hidden = !show;
        if (show) visibleCount++;
      });
      if (empty) empty.hidden = visibleCount > 0;
    }

    buttons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        buttons.forEach(function (b) { b.classList.remove("active"); });
        btn.classList.add("active");
        activeCat = btn.getAttribute("data-filter-btn") || "Semua";
        applyFilter();
      });
    });

    if (searchInput) {
      searchInput.addEventListener("input", applyFilter);
    }
  }

  initFilter("news", "#newsList", "#newsEmpty", "newsSearch");
  initFilter("staff", "#staffList", "#staffEmpty", "staffSearch");
  initFilter("facility", "#facilityGallery", "#facilityEmpty", null);

  // 4. Copy QR profile link button (pengajar.html — MTR I1 Kad Nama Staf)
  document.querySelectorAll("[data-copy-profile]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var anchor = btn.getAttribute("data-copy-profile");
      var url = window.location.origin + window.location.pathname + "#" + anchor;
      var orig = btn.textContent;
      function markCopied() {
        btn.classList.add("copied");
        btn.textContent = "Pautan Disalin ✓";
        setTimeout(function () {
          btn.classList.remove("copied");
          btn.textContent = orig;
        }, 2000);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(markCopied).catch(function () {
          window.prompt("Salin pautan profil untuk kod QR:", url);
        });
      } else {
        window.prompt("Salin pautan profil untuk kod QR:", url);
      }
    });
  });

  // 5. Enquiry form — submits to Google Sheets via existing Apps Script Web App
  var enquiryForm = document.getElementById("enquiryForm");
  if (enquiryForm) {
    var endpoint = enquiryForm.getAttribute("data-endpoint");
    enquiryForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var submitBtn = enquiryForm.querySelector('button[type="submit"]');
      var originalBtnText = submitBtn ? submitBtn.textContent : "";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Menghantar...";
      }
      fetch(endpoint, {
        method: "POST",
        mode: "no-cors",
        body: new FormData(enquiryForm)
      })
        .then(function () {
          var successBox = document.getElementById("formSuccess");
          if (successBox) {
            successBox.hidden = false;
            successBox.scrollIntoView({ behavior: "smooth", block: "center" });
          }
          enquiryForm.reset();
        })
        .catch(function () {
          alert("Maaf, berlaku ralat semasa menghantar borang. Sila cuba lagi atau hubungi kami terus melalui telefon atau e-mel.");
        })
        .finally(function () {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = originalBtnText;
          }
        });
    });
  }

  // 6. Aduan form — supports pre-active staging mode & anonymous toggle
  var aduanForm = document.getElementById("aduanForm");
  if (aduanForm) {
    var sulitCheckbox = document.getElementById("aduanSulit");
    var identityFields = document.getElementById("aduanIdentityFields");
    if (sulitCheckbox && identityFields) {
      sulitCheckbox.addEventListener("change", function () {
        identityFields.hidden = sulitCheckbox.checked;
        identityFields.querySelectorAll("input").forEach(function (inp) {
          inp.required = !sulitCheckbox.checked && inp.getAttribute("data-required-when-open") === "true";
        });
      });
    }

    aduanForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var enabled = aduanForm.getAttribute("data-enabled") === "true";
      var aduanEndpoint = aduanForm.getAttribute("data-endpoint") || "";
      var feedback = document.getElementById("aduanFeedback");

      if (!enabled || !aduanEndpoint) {
        if (feedback) {
          feedback.hidden = false;
          feedback.className = "notice-box mt-20";
          feedback.innerHTML = "<strong>Mod Pratonton (Pra-Aktif):</strong> Borang ini belum menghantar data kerana Pegawai Bertanggungjawab (PIC) Aduan rasmi belum dilantik. Buat masa ini, sila hubungi kami terus di <a href='tel:+6054665949'><u>05-466 5949</u></a> atau <a href='mailto:kolej_sriayu@yahoo.com'><u>kolej_sriayu@yahoo.com</u></a>.";
          feedback.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
      }

      var submitBtn = aduanForm.querySelector('button[type="submit"]');
      var originalText = submitBtn ? submitBtn.textContent : "";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Menghantar aduan...";
      }

      fetch(aduanEndpoint, {
        method: "POST",
        mode: "no-cors",
        body: new FormData(aduanForm)
      })
        .then(function () {
          if (feedback) {
            feedback.hidden = false;
            feedback.className = "form-success";
            feedback.textContent = "Terima kasih. Aduan anda telah direkodkan dalam sistem rasmi KTSA untuk tindakan susulan pihak pengurusan.";
            feedback.scrollIntoView({ behavior: "smooth", block: "center" });
          }
          aduanForm.reset();
        })
        .catch(function () {
          alert("Maaf, berlaku ralat semasa menghantar aduan. Sila hubungi pejabat KTSA secara terus.");
        })
        .finally(function () {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = originalText;
          }
        });
    });
  }
});
