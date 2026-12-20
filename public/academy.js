(function () {
  "use strict";

  // Mobile navigation
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.querySelector(".site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    nav.addEventListener("click", function (event) {
      if (event.target.closest("a")) {
        nav.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  // Supporting artifact upload: send file as base64 JSON to /api/artifacts
  document.querySelectorAll("[data-upload-artifact]").forEach(function (button) {
    button.addEventListener("click", function () {
      var input = document.getElementById("artifact-file");
      var status = document.getElementById("upload-status");
      if (!input || !input.files || !input.files.length) {
        if (status) status.textContent = "Choose a document first.";
        return;
      }
      var file = input.files[0];
      if (file.size > 8 * 1024 * 1024) {
        if (status) status.textContent = "That file is larger than 8 MB.";
        return;
      }
      button.disabled = true;
      if (status) status.textContent = "Uploading...";
      var reader = new FileReader();
      reader.onload = function () {
        var base64 = String(reader.result || "").split(",")[1] || "";
        fetch("/api/artifacts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            enrollment_id: Number(button.dataset.enrollment || 0),
            journal_entry_id: Number(button.dataset.entry || 0) || null,
            filename: file.name,
            mime: file.type || "application/octet-stream",
            data: base64,
          }),
        })
          .then(function (r) { return r.json(); })
          .then(function (body) {
            if (!body.ok) throw new Error(body.error || "Upload failed.");
            if (status) status.textContent = "Uploaded.";
            window.location.reload();
          })
          .catch(function (err) {
            if (status) status.textContent = err.message || "Upload failed.";
            button.disabled = false;
          });
      };
      reader.onerror = function () {
        if (status) status.textContent = "Could not read the file.";
        button.disabled = false;
      };
      reader.readAsDataURL(file);
    });
  });
})();
