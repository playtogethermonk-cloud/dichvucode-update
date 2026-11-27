import importlib.util
import pathlib
import unittest

source = pathlib.Path(__file__).resolve().parents[1] / 'scripts' / 'smm-legacy-sanitize.py'
spec = importlib.util.spec_from_file_location('smm_legacy_sanitize', source)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

class TestSmmLegacySanitize(unittest.TestCase):
    def test_sql_escape_parser_and_private_columns_not_exported(self):
        sql = """INSERT INTO `categories` (`id`,`name`,`supplier_id`) VALUES
        (8,'&lt;b&gt;News&lt;/b&gt;',1);
        INSERT INTO `services` (`id`,`category_id`,`supplier_id`,`name`,`type`,`price`,`min`,`max`,`api_key`) VALUES
        (9,8,1,'Test \\'quoted\\' service','Default',0.2000,10,1000,'TOP_SECRET'),
        (10,8,2,'Other supplier','Default',0.3,10,100,'SECRET_2');
        """
        out = mod.sanitize_dump(sql, 1)
        self.assertEqual(out['statistics']['selectedServices'], 1)
        self.assertEqual(out['categories'][0]['name'], 'News')
        self.assertEqual(out['services'][0]['name'], "Test 'quoted' service")
        self.assertNotIn('TOP_SECRET', str(out))
        self.assertNotIn('api_key', str(out))
    def test_invalid_price_and_category_rejected(self):
        sql = """INSERT INTO `categories` (`id`,`name`) VALUES (1,'A');
        INSERT INTO `services` (`id`,`category_id`,`supplier_id`,`name`,`type`,`price`,`min`,`max`) VALUES
        (1,1,7,'Invalid price','Default',-9,10,100),(2,999,7,'Missing category','Default',0.1,10,100);
        """
        out = mod.sanitize_dump(sql, 7)
        self.assertEqual(out['services'], [])
        self.assertEqual(out['statistics']['rejectedRows'], 2)
    def test_duplicate_id_rejected(self):
        sql = """INSERT INTO `categories` (`id`,`name`) VALUES (1,'A');
        INSERT INTO `services` (`id`,`category_id`,`supplier_id`,`name`,`type`,`price`,`min`,`max`) VALUES
        (1,1,7,'One','Default',1,10,100),(1,1,7,'Duplicate','Default',1,10,100);
        """
        out = mod.sanitize_dump(sql,7)
        self.assertEqual(out['statistics']['selectedServices'], 1)
        self.assertEqual(out['statistics']['rejectedRows'], 1)

if __name__ == '__main__':
    unittest.main()
