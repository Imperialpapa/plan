import styles from "./named-list.module.css";

/** Short names, each with a line about it. */
export function NamedList({ items }: { items: { name: string; what: string }[] }) {
  return (
    <dl className={styles.list}>
      {items.map(({ name, what }) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd className="soft">{what}</dd>
        </div>
      ))}
    </dl>
  );
}
