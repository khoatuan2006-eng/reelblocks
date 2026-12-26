// Keeps time for the page. A browser slows the clock of a page that lies behind others, but not the clock of a worker:
// without this, a film that waits for the user would be told late, and the command would take the page for closed.
setInterval(() => postMessage(0), 1500);
