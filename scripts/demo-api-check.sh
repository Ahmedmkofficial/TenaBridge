B=localhost:4000/api/v1
login(){ curl -s -X POST $B/auth/login -H 'Content-Type: application/json' -d "{\"identifier\":\"$1\",\"password\":\"$2\"}" | jq -r '.data.accessToken // empty'; }
PT=$(login patient1@tenabridge.test Demo-Patient-123)
PH=$(login pharmacist1@tenabridge.test Demo-Pharma-123)
PH2=$(login pharmacist2@tenabridge.test Demo-Pharma-123)
[ -n "$PT" ] && [ -n "$PH" ] && [ -n "$PH2" ] || { echo "LOGIN FAILED: is the API running on port 4000 and is the database seeded?"; exit 1; }
S(){ curl -s -G "$B/medicines/search" -H "Authorization: Bearer $PT" --data-urlencode "q=$1" --data-urlencode sort=price | jq -r '.. | objects | select(has("price")) | "\(.price)  \(.pharmacy.name? // "")"' | head -${2:-5}; }
MED=$(curl -s $B/pharmacy/inventory -H "Authorization: Bearer $PH" | jq -r '.data[0].medicineId')
NAME=$(curl -s $B/pharmacy/inventory -H "Authorization: Bearer $PH" | jq -r '.data[0].medicine.genericName')
echo "testing with $NAME ($MED)"
echo "== before"; S "$NAME"
curl -s -X PUT $B/pharmacy/inventory -H "Authorization: Bearer $PH" -H 'Content-Type: application/json' -d "{\"medicineId\":\"$MED\",\"quantityTotal\":50,\"price\":\"11.11\",\"isListed\":true,\"movementType\":\"ADJUSTMENT\",\"note\":\"demo price change\"}" | head -c 400; echo
echo "== after (11.11 should be first)"; S "$NAME"
echo "== pharmacist 2 inventory containing 11.11 (expect 0)"
curl -s $B/pharmacy/inventory -H "Authorization: Bearer $PH2" | grep -c "11.11"
echo "== negative stock adjust should be blocked"
curl -s -X POST $B/pharmacy/inventory/$MED/adjust -H "Authorization: Bearer $PH" -H 'Content-Type: application/json' -d '{"quantityTotal":-1,"reason":"test"}' | jq -c .error
