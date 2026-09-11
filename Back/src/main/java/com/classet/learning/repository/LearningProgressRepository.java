package com.classet.learning.repository;

import com.classet.learning.entity.LearningProgress;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LearningProgressRepository extends JpaRepository<LearningProgress, Long> {

    Optional<LearningProgress> findByUserId(Long userId);
}
