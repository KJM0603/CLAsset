package com.classet.learning.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(
        name = "learning_response_item",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_learning_response_item_response_item",
                columnNames = {"response_id", "item_id"}))
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LearningResponseItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "response_id", nullable = false)
    private LearningResponse response;

    @Column(name = "item_id", nullable = false, length = 50)
    private String itemId;

    @Column(name = "selected_option_id", nullable = false, length = 50)
    private String selectedOptionId;

    LearningResponseItem(LearningResponse response, String itemId, String selectedOptionId) {
        this.response = response;
        this.itemId = itemId;
        this.selectedOptionId = selectedOptionId;
    }
}
