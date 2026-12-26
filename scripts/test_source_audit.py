import unittest
from prepare_source_audit import preprocess

class SourceAuditTests(unittest.TestCase):
    def test_known_false_and_nested_else(self):
        self.assertEqual(preprocess(["a","!#if ext_abp","b","!#if cap_html_filtering","c","!#else","d","!#endif","!#else","e","!#endif","f"]),(["a","e","f"],3))
    def test_unknown_and_unbalanced_rejected(self):
        for lines in (["!#if unknown"],["!#if ext_abp"],["!#endif"],["!#include anything"],["%include evil%"],["!#if ext_abp","!#else","!#else","!#endif"]):
            with self.assertRaises(ValueError):preprocess(lines)
if __name__=="__main__":unittest.main()
