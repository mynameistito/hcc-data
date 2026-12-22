# MCP resources

These JSON resources expose approved catalogue information and download links. The same authorisation applies when using the equivalent tool.

| URI or template | Contents |
| --- | --- |
| `hccdata://datasets` | Approved dataset catalogue with source and coverage metadata |
| `hccdata://datasets/{id}` | Dataset detail and release metadata |
| `hccdata://datasets/{id}/schema` | Published fields and observed types |
| `hccdata://datasets/{id}/status` | One dataset's source freshness and release metadata |
| `hccdata://sources` | Publisher, link, attribution and licence for approved datasets |
| `hccdata://status` | Source freshness and caveats across approved datasets |
| `hccdata://suburbs/{id}` | Published locality profile for a suburb slug, for example `hamilton-east` |
| `hccdata://methodology` | Date boundaries, missing observations and citation guidance |
| `hccdata://datasets/cycling-count/downloads/monthly` | Authorised CSV link for monthly cycling detections and a coverage note |

Templates use IDs from the public catalogue. The monthly cycling resource returns a link to the CSV served by REST. Use the CSV's observed-day and site columns when interpreting differences between months. [Tool inputs and output metadata](tools.md)
