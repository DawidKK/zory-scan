from lamp_extractor.export import merge_duplicates


def test_merge_keeps_best_of_close_lamps():
    lamps = [(0.0, 0.0, 0.8, 'a'), (0.2, 0.0, 0.9, 'b'), (1.5, 0.0, 0.7, 'a')]
    assert sorted(merge_duplicates(lamps)) == [(0.2, 0.0, 0.9, 'b'), (1.5, 0.0, 0.7, 'a')]


def test_merge_empty():
    assert merge_duplicates([]) == []
