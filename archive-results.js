const matchControls = document.querySelector(".match-controls");
matchControls.hidden = false;
matchControls.addEventListener("click", event => {
  const button = event.target.closest("button[data-expanded]");
  if (!button) return;
  for (const match of document.querySelectorAll(".result-match")) {
    match.open = button.dataset.expanded === "true";
  }
});
