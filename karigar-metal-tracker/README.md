# Karigar Metal Tracker

A small web app for a jewellery workshop: give metal to a karigar (worker), record the finished pieces and scrap that come back, and see what is still with each karigar and how much was lost (wastage).

## How it works
- **Job** = one lot of metal given to one karigar (Gold 22K, Silver 925 …). You can give more metal to the same job later.
- **Receive finished / Receive scrap** = what the karigar brings back (weights in grams, 3 decimals).
- **Close job** = whatever is still not returned is counted as **loss**. Loss % is compared with the wastage % allowed for that karigar; above the limit shows in red.
- **Home** shows metal with karigars (gross and fine/pure weight), overdue jobs, this month's movement and wastage per karigar.
- **Karigars → Statement** prints a karigar's full ledger. **Settings → Download Excel** exports everything.

## Run on a computer
    npm install
    node server.js        # open http://localhost:3000
First login: `owner` / `owner123` – the app forces a new password.

## Put it online (Hostinger Node.js web app)
1. Zip this folder (without `node_modules`), create a new Node.js web app / subdomain and upload the zip.
2. Add environment variable `DATA_DIR` = a full path **outside** the app folder, e.g. `/home/<user>/karigar-data`, and create that folder. Otherwise every redeploy wipes the data.
3. Redeploy; Runtime logs should show `Data folder: /home/<user>/karigar-data`.
The app keeps 30 daily backups in `<DATA_DIR>/backups`.

Stack: Node 22, Express, node:sqlite, plain JavaScript front-end. Set `NO_DEMO=1` to start without sample data.
