/** Only paired **keywords** are styled; HTML and other Markdown stay plain text. */
export default function LearningText({ text }: { text: string }) {
  return text.split(/(\*\*[^*\n]+\*\*)/g).map((part, index) =>
    /^\*\*[^*\n]+\*\*$/.test(part) ? (
      <strong key={index} className="font-bold text-primary-hover">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  );
}
