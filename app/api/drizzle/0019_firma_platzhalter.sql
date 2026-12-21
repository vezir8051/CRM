-- Testvorlagen: Name der eigenen Firma statt nur der Filiale (neuer Platzhalter firma.name)
UPDATE vorlage
SET inhalt = replace(replace(inhalt,
  'Zwischen {{filiale.name}} und', 'Zwischen {{firma.name}}, Filiale {{filiale.name}}, und'),
  'Verleiher: {{filiale.name}}', 'Verleiher: {{firma.name}}, Filiale {{filiale.name}}')
WHERE is_test AND datei IS NULL;
