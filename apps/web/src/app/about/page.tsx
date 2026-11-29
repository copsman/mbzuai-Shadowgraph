export default function About() {
  return (
    <div className="panel" style={{ maxWidth: 820 }}>
      <h1>About Shadowgraph</h1>
      <p>
        Shadowgraph finds hidden connections in a large file collection from <b>metadata only</b>:
        authors and last editors, organizations, authoring software, cameras, embedded dates and
        content hashes.
      </p>
      <ul>
        <li>
          Files link to <b>people</b>, <b>software</b> and <b>devices</b>; files link directly only
          when they are exact duplicates or were created within 10 minutes on the same device or
          software.
        </li>
        <li>
          Every link stores the metadata fields that created it. Generic values such as
          “Administrator” are hidden by default.
        </li>
        <li>
          Name variants (jsmith, J. Smith, Smith, John) are merged into identities by Jev, a
          decision model from TypeSafe AI; categories are assigned the same way.
        </li>
        <li>
          Plain-English questions are answered with a read-only SQL query whose text and results are
          always shown.
        </li>
      </ul>
      <p className="note">
        Links and merges are leads to verify, not conclusions. Data: a 19,726-file sample of the
        public Govdocs1 corpus (threads 000–019).
      </p>
    </div>
  );
}
