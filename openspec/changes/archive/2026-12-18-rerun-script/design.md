# Design

Re-run is done in the web app: `POST …/scripts/stop` (answers once the run shows stopped), then
`POST …/scripts/run`. No new endpoint. The page tracks which rows are re-running in a set, like it does for
stopping; a row that is stopping or re-running disables both actions.
